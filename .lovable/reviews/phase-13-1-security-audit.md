# Phase 13.1 — Security audit (findings + proposed migration)

## Confirmed findings
1. **HIGH — Anyone can send fake notifications.** `create_notification(_user_id,_actor_id,…,_link)` is SECURITY DEFINER and callable by `anon`/`authenticated`. Any caller can spoof any actor and send phishing links to any user.
2. **HIGH — Anyone can write to the admin audit log / mess with trust scores.** `log_admin_action` is executable by anon (it checks staff role inside, so lower risk); `recalculate_seller_trust(p_user_id)` is executable by anon, so anyone can trigger recalculation and read any seller's trust score and level.
3. **MEDIUM — Private message tampering.** `messages` UPDATE allows either participant to change any column of any message (content, sender_id) and has no WITH CHECK.
4. **MEDIUM — Conversation hijack.** `conversations` UPDATE has no WITH CHECK, so a participant can rewrite participant_1/2 and swap themselves out or another user in.
5. **MEDIUM — Order status not enforced.** `marketplace_orders` UPDATE lets the buyer or the seller set any status (a seller can mark an order `completed`). The guard trigger locks price/fees/parties only.
6. **LOW — Counter inflation.** `increment_article_views/comments`, `increment_question_views/answers` are callable by anon.
7. **LOW — Usage-count probe.** `ai_usage_count_today(_user_id)` lets anyone read another user's AI usage count.
8. **FIXED — AI rate limits failed open.** ai-chat skipped the limit on errors; ai-forum treated a failed count as 0. Both now return 503.

## Verified OK
Private profiles (no email/phone columns; public only if is_public), user_roles/staff_roles (admin-only writes), support tickets + internal notes, appeals, verification requests (reviewer-only fields guarded by trigger), proposals, disputes, order messages/deliverables, payout accounts, private storage buckets (owner folder + staff), AI endpoints require a signed-in user.

## Hypothetical risks (not confirmed)
- Client admin pages rely on UI gating, but every backing table checks roles server-side.
- Mention parsing in reply notifications matches by display name, so a name collision could notify the wrong user.

## Proposed migration (needs approval)
```sql
REVOKE EXECUTE ON FUNCTION public.create_notification(uuid,uuid,text,text,text,text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.recalculate_seller_trust(uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ai_usage_count_today(uuid,text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.log_admin_action(text,text,text,text,jsonb,jsonb,jsonb) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.increment_question_answers(uuid), public.increment_article_comments(uuid) FROM public, anon, authenticated;
-- messages: only the recipient may mark read; content/sender immutable
CREATE OR REPLACE FUNCTION public.guard_message_update() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN NEW.content:=OLD.content; NEW.sender_id:=OLD.sender_id; NEW.conversation_id:=OLD.conversation_id; RETURN NEW; END $$;
CREATE TRIGGER guard_message_update BEFORE UPDATE ON public.messages FOR EACH ROW EXECUTE FUNCTION public.guard_message_update();
-- conversations: participants immutable
ALTER POLICY "Users can update own conversations" ON public.conversations
  WITH CHECK (auth.uid() IN (participant_1, participant_2));
CREATE OR REPLACE FUNCTION public.guard_conversation_update() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN NEW.participant_1:=OLD.participant_1; NEW.participant_2:=OLD.participant_2; RETURN NEW; END $$;
CREATE TRIGGER guard_conversation_update BEFORE UPDATE ON public.conversations FOR EACH ROW EXECUTE FUNCTION public.guard_conversation_update();
```
Before applying: `src/lib/trust/api.ts` calls `recalculate_seller_trust` from the browser, so that line must either be kept or replaced with a self-only wrapper (`IF p_user_id <> auth.uid() AND NOT is_ts_staff(auth.uid()) THEN RAISE`). No other revoked function is called by the app. Order status transitions per role need your rules (separate small change).

**Rollback:** `GRANT EXECUTE … TO authenticated` on each function; `DROP TRIGGER guard_message_update ON messages; DROP TRIGGER guard_conversation_update ON conversations;` drop both guard functions; `ALTER POLICY … WITH CHECK (true)` is not needed (the old policy had none, so re-run `ALTER POLICY` without WITH CHECK by recreating it). No data is modified.
