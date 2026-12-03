CREATE OR REPLACE FUNCTION public.validate_daily_checkin()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.checkin_date IS DISTINCT FROM (now() AT TIME ZONE 'UTC')::date
     OR NEW.points_earned IS DISTINCT FROM 5 THEN
    RAISE EXCEPTION 'invalid_daily_checkin' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_daily_checkin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_daily_checkin() TO service_role;
CREATE TRIGGER validate_daily_checkin BEFORE INSERT ON public.daily_checkins
FOR EACH ROW EXECUTE FUNCTION public.validate_daily_checkin();

CREATE OR REPLACE FUNCTION public.award_points_for_checkin()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_last_checkin DATE; v_current_streak INTEGER; v_longest_streak INTEGER;
  v_bonus_points INTEGER := 0; v_total_points INTEGER;
BEGIN
  PERFORM set_config('app.bypass_gamification_check', 'true', true);
  SELECT last_checkin_date, current_streak, longest_streak
  INTO v_last_checkin, v_current_streak, v_longest_streak
  FROM profiles WHERE user_id = NEW.user_id FOR UPDATE;
  IF v_last_checkin IS NULL OR v_last_checkin < NEW.checkin_date - INTERVAL '1 day' THEN
    v_current_streak := 1;
  ELSIF v_last_checkin = NEW.checkin_date - INTERVAL '1 day' THEN
    v_current_streak := COALESCE(v_current_streak, 0) + 1;
  ELSE
    v_current_streak := COALESCE(v_current_streak, 1);
  END IF;
  IF v_current_streak > COALESCE(v_longest_streak, 0) THEN v_longest_streak := v_current_streak; END IF;
  CASE
    WHEN v_current_streak = 7 THEN v_bonus_points := 25;
    WHEN v_current_streak = 14 THEN v_bonus_points := 50;
    WHEN v_current_streak = 30 THEN v_bonus_points := 100;
    WHEN v_current_streak = 60 THEN v_bonus_points := 200;
    WHEN v_current_streak = 90 THEN v_bonus_points := 300;
    WHEN v_current_streak % 100 = 0 AND v_current_streak > 0 THEN v_bonus_points := 500;
    ELSE v_bonus_points := 0;
  END CASE;
  v_total_points := NEW.points_earned + v_bonus_points;
  UPDATE profiles
  SET points = COALESCE(points, 0) + v_total_points, current_streak = v_current_streak,
      longest_streak = v_longest_streak, last_checkin_date = NEW.checkin_date, updated_at = now()
  WHERE user_id = NEW.user_id;
  PERFORM set_config('app.bypass_gamification_check', 'false', true);
  RETURN NEW;
END;
$function$;

DROP TRIGGER award_streak_badges_trigger ON public.daily_checkins;
CREATE TRIGGER zz_award_streak_badges_trigger AFTER INSERT ON public.daily_checkins
FOR EACH ROW EXECUTE FUNCTION public.award_streak_badges();

CREATE OR REPLACE FUNCTION public.deduct_points_for_redemption()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_reward public.rewards%ROWTYPE; v_points integer;
  v_previous_bypass text := current_setting('app.bypass_gamification_check', true);
BEGIN
  SELECT * INTO v_reward FROM public.rewards WHERE id = NEW.reward_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'reward_not_found'; END IF;
  IF v_reward.is_active IS DISTINCT FROM true OR v_reward.points_cost <= 0
     OR NEW.points_spent IS DISTINCT FROM v_reward.points_cost THEN
    RAISE EXCEPTION 'invalid_reward_price';
  END IF;
  IF v_reward.stock = 0 OR v_reward.stock < -1 THEN RAISE EXCEPTION 'reward_out_of_stock'; END IF;
  SELECT COALESCE(points,0) INTO v_points FROM public.profiles WHERE user_id = NEW.user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;
  IF v_points < v_reward.points_cost THEN
    RAISE EXCEPTION 'Insufficient points. User has % points but needs %', v_points, v_reward.points_cost;
  END IF;
  PERFORM set_config('app.bypass_gamification_check','true',true);
  UPDATE public.profiles SET points = points - v_reward.points_cost, updated_at = now() WHERE user_id = NEW.user_id;
  IF v_reward.stock > 0 THEN UPDATE public.rewards SET stock = stock - 1 WHERE id = NEW.reward_id; END IF;
  PERFORM set_config('app.bypass_gamification_check',COALESCE(v_previous_bypass,'false'),true);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_challenge(p_challenge_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_challenge public.weekly_challenges%ROWTYPE;
  v_progress public.user_challenge_progress%ROWTYPE;
  v_refresh jsonb;
  v_previous_bypass text := current_setting('app.bypass_gamification_check',true);
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success',false,'error','Not authenticated'); END IF;
  SELECT * INTO v_challenge FROM public.weekly_challenges
    WHERE id = p_challenge_id AND is_active = true AND week_start <= v_today AND week_end >= v_today FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Challenge not active in this period'); END IF;
  PERFORM 1 FROM public.profiles WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Profile not found'); END IF;
  v_refresh := public.refresh_challenge_progress(p_challenge_id);
  IF COALESCE((v_refresh->>'success')::boolean,false) = false THEN RETURN v_refresh; END IF;
  SELECT * INTO v_progress FROM public.user_challenge_progress
    WHERE user_id = v_uid AND challenge_id = p_challenge_id FOR UPDATE;
  IF NOT FOUND OR v_progress.current_progress < v_challenge.target_count THEN
    RETURN jsonb_build_object('success',false,'error','Challenge not completed yet');
  END IF;
  IF v_progress.points_awarded THEN RETURN jsonb_build_object('success',false,'error','Points already awarded'); END IF;
  PERFORM set_config('app.bypass_gamification_check','true',true);
  UPDATE public.profiles SET points = COALESCE(points,0) + v_challenge.reward_points, updated_at = now() WHERE user_id = v_uid;
  UPDATE public.user_challenge_progress SET points_awarded = true, is_completed = true, completed_at = now(), updated_at = now()
    WHERE user_id = v_uid AND challenge_id = p_challenge_id;
  PERFORM set_config('app.bypass_gamification_check',COALESCE(v_previous_bypass,'false'),true);
  RETURN jsonb_build_object('success',true,'points_awarded',v_challenge.reward_points);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.complete_challenge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_challenge(uuid) TO authenticated, service_role;