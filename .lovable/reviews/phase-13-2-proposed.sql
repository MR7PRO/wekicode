-- REVIEW ONLY: not applied. No live balances or historical rows are updated.
-- Apply using the approved migration tool only after isolated staging validation.
BEGIN;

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
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_last_checkin DATE;
  v_current_streak INTEGER;
  v_longest_streak INTEGER;
  v_bonus_points INTEGER := 0;
  v_total_points INTEGER;
BEGIN
  -- Set session variable to bypass gamification check
  PERFORM set_config('app.bypass_gamification_check', 'true', true);
  
  -- Get current streak info
  SELECT last_checkin_date, current_streak, longest_streak 
  INTO v_last_checkin, v_current_streak, v_longest_streak
  FROM profiles
  WHERE user_id = NEW.user_id FOR UPDATE;
  
  -- Calculate new streak
  IF v_last_checkin IS NULL OR v_last_checkin < NEW.checkin_date - INTERVAL '1 day' THEN
    -- Reset streak if more than 1 day gap
    v_current_streak := 1;
  ELSIF v_last_checkin = NEW.checkin_date - INTERVAL '1 day' THEN
    -- Continue streak
    v_current_streak := COALESCE(v_current_streak, 0) + 1;
  ELSE
    -- Same day or future date, keep current streak
    v_current_streak := COALESCE(v_current_streak, 1);
  END IF;
  
  -- Update longest streak if needed
  IF v_current_streak > COALESCE(v_longest_streak, 0) THEN
    v_longest_streak := v_current_streak;
  END IF;
  
  -- Calculate bonus points based on streak milestones
  CASE
    WHEN v_current_streak = 7 THEN v_bonus_points := 25;   -- 1 week streak
    WHEN v_current_streak = 14 THEN v_bonus_points := 50;  -- 2 weeks streak
    WHEN v_current_streak = 30 THEN v_bonus_points := 100; -- 1 month streak
    WHEN v_current_streak = 60 THEN v_bonus_points := 200; -- 2 months streak
    WHEN v_current_streak = 90 THEN v_bonus_points := 300; -- 3 months streak
    WHEN v_current_streak % 100 = 0 AND v_current_streak > 0 THEN v_bonus_points := 500; -- Every 100 days
    ELSE v_bonus_points := 0;
  END CASE;
  
  v_total_points := NEW.points_earned + v_bonus_points;
  
  -- Update profile with points and streak
  UPDATE profiles
  SET points = COALESCE(points, 0) + v_total_points,
      current_streak = v_current_streak,
      longest_streak = v_longest_streak,
      last_checkin_date = NEW.checkin_date,
      updated_at = now()
  WHERE user_id = NEW.user_id;
  
  -- Reset bypass flag
  PERFORM set_config('app.bypass_gamification_check', 'false', true);
  
  RETURN NEW;
END;
$function$;

-- AFTER triggers execute alphabetically: award points/streak before badges.
DROP TRIGGER award_streak_badges_trigger ON public.daily_checkins;
CREATE TRIGGER zz_award_streak_badges_trigger AFTER INSERT ON public.daily_checkins
FOR EACH ROW EXECUTE FUNCTION public.award_streak_badges();

CREATE OR REPLACE FUNCTION public.deduct_points_for_redemption()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_reward public.rewards%ROWTYPE;
  v_points integer;
  v_previous_bypass text := current_setting('app.bypass_gamification_check', true);
BEGIN
  SELECT * INTO v_reward FROM public.rewards WHERE id = NEW.reward_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'reward_not_found'; END IF;
  IF v_reward.is_active IS DISTINCT FROM true OR v_reward.points_cost <= 0
     OR NEW.points_spent IS DISTINCT FROM v_reward.points_cost THEN
    RAISE EXCEPTION 'invalid_reward_price';
  END IF;
  -- Preserve NULL and the schema default -1 as unlimited-stock sentinels.
  IF v_reward.stock = 0 OR v_reward.stock < -1 THEN
    RAISE EXCEPTION 'reward_out_of_stock';
  END IF;
  SELECT COALESCE(points,0) INTO v_points FROM public.profiles
    WHERE user_id = NEW.user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;
  IF v_points < v_reward.points_cost THEN
    RAISE EXCEPTION 'Insufficient points. User has % points but needs %', v_points, v_reward.points_cost;
  END IF;
  PERFORM set_config('app.bypass_gamification_check','true',true);
  UPDATE public.profiles SET points = points - v_reward.points_cost, updated_at = now()
    WHERE user_id = NEW.user_id;
  IF v_reward.stock > 0 THEN
    UPDATE public.rewards SET stock = stock - 1 WHERE id = NEW.reward_id;
  END IF;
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
    WHERE id = p_challenge_id AND is_active = true
      AND week_start <= v_today AND week_end >= v_today FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Challenge not active in this period'); END IF;
  -- Serialize claims by user before recalculating the existing progress record.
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
  UPDATE public.profiles SET points = COALESCE(points,0) + v_challenge.reward_points,
    updated_at = now() WHERE user_id = v_uid;
  UPDATE public.user_challenge_progress SET points_awarded = true, is_completed = true,
    completed_at = now(), updated_at = now()
    WHERE user_id = v_uid AND challenge_id = p_challenge_id;
  PERFORM set_config('app.bypass_gamification_check',COALESCE(v_previous_bypass,'false'),true);
  RETURN jsonb_build_object('success',true,'points_awarded',v_challenge.reward_points);
END;
$$;
COMMIT;
