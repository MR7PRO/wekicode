-- REVIEW ONLY. Restores pre-audit behavior (including identified weaknesses).
-- Does not undo legitimate points earned/spent after deployment.
BEGIN;
DROP TRIGGER validate_daily_checkin ON public.daily_checkins;
DROP FUNCTION public.validate_daily_checkin();
DROP TRIGGER zz_award_streak_badges_trigger ON public.daily_checkins;
CREATE TRIGGER award_streak_badges_trigger AFTER INSERT ON public.daily_checkins
FOR EACH ROW EXECUTE FUNCTION public.award_streak_badges();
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
  WHERE user_id = NEW.user_id;
  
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
CREATE OR REPLACE FUNCTION public.deduct_points_for_redemption()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_current_points INTEGER;
BEGIN
  -- Set session variable to bypass gamification check
  PERFORM set_config('app.bypass_gamification_check', 'true', true);
  
  -- Get current points
  SELECT COALESCE(points, 0) INTO v_current_points
  FROM profiles
  WHERE user_id = NEW.user_id;
  
  -- Check if user has enough points
  IF v_current_points < NEW.points_spent THEN
    PERFORM set_config('app.bypass_gamification_check', 'false', true);
    RAISE EXCEPTION 'Insufficient points. User has % points but needs %', v_current_points, NEW.points_spent;
  END IF;
  
  -- Deduct points from profile
  UPDATE profiles
  SET points = points - NEW.points_spent,
      updated_at = now()
  WHERE user_id = NEW.user_id;
  
  -- Update reward stock if applicable
  UPDATE rewards
  SET stock = stock - 1
  WHERE id = NEW.reward_id
    AND stock IS NOT NULL
    AND stock > 0;
  
  -- Reset bypass flag
  PERFORM set_config('app.bypass_gamification_check', 'false', true);
  
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.complete_challenge(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_challenge RECORD;
  v_progress RECORD;
  v_result jsonb;
BEGIN
  -- Get challenge info
  SELECT * INTO v_challenge FROM weekly_challenges WHERE id = p_challenge_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Challenge not found');
  END IF;

  -- Get user progress
  SELECT * INTO v_progress FROM user_challenge_progress 
  WHERE user_id = auth.uid() AND challenge_id = p_challenge_id;
  
  IF NOT FOUND OR v_progress.current_progress < v_challenge.target_count THEN
    RETURN jsonb_build_object('success', false, 'error', 'Challenge not completed yet');
  END IF;

  IF v_progress.points_awarded THEN
    RETURN jsonb_build_object('success', false, 'error', 'Points already awarded');
  END IF;

  -- Set bypass flag
  PERFORM set_config('app.bypass_gamification_check', 'true', true);

  -- Award points
  UPDATE profiles SET points = COALESCE(points, 0) + v_challenge.reward_points, updated_at = now()
  WHERE user_id = auth.uid();

  -- Mark as awarded
  UPDATE user_challenge_progress SET points_awarded = true, is_completed = true, completed_at = now(), updated_at = now()
  WHERE user_id = auth.uid() AND challenge_id = p_challenge_id;

  -- Reset bypass
  PERFORM set_config('app.bypass_gamification_check', 'false', true);

  RETURN jsonb_build_object('success', true, 'points_awarded', v_challenge.reward_points);
END;
$function$;
COMMIT;
