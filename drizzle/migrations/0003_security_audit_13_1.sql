REVOKE EXECUTE ON FUNCTION public.create_notification(uuid,uuid,text,text,text,text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ai_usage_count_today(uuid,text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.log_admin_action(text,text,text,text,jsonb,jsonb,jsonb) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.increment_question_answers(uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_article_comments(uuid) FROM public, anon, authenticated;

ALTER FUNCTION public.recalculate_seller_trust(uuid) RENAME TO recalculate_seller_trust_internal;
REVOKE EXECUTE ON FUNCTION public.recalculate_seller_trust_internal(uuid) FROM public, anon, authenticated;
CREATE FUNCTION public.recalculate_seller_trust(p_user_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR (p_user_id <> auth.uid() AND NOT public.is_ts_staff(auth.uid())) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  RETURN public.recalculate_seller_trust_internal(p_user_id);
END $$;
REVOKE EXECUTE ON FUNCTION public.recalculate_seller_trust(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.recalculate_seller_trust(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_message_update() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.content := OLD.content; NEW.sender_id := OLD.sender_id; NEW.conversation_id := OLD.conversation_id; RETURN NEW; END $$;
CREATE TRIGGER guard_message_update BEFORE UPDATE ON public.messages FOR EACH ROW EXECUTE FUNCTION public.guard_message_update();

CREATE OR REPLACE FUNCTION public.guard_conversation_update() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.participant_1 := OLD.participant_1; NEW.participant_2 := OLD.participant_2; RETURN NEW; END $$;
CREATE TRIGGER guard_conversation_update BEFORE UPDATE ON public.conversations FOR EACH ROW EXECUTE FUNCTION public.guard_conversation_update();
ALTER POLICY "Users can update own conversations" ON public.conversations
  WITH CHECK (auth.uid() = participant_1 OR auth.uid() = participant_2);