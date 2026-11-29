# Phase 13.1 — Verified security audit status

## Applied and confirmed from live configuration

The approved migration `drizzle/migrations/0003_security_audit_13_1.sql` is already applied and was saved in commit `9e44c03`. It was not reapplied. No existing business records were changed during this verification.

| Severity before fix | Finding | Evidence and current status |
| --- | --- | --- |
| High | Forged notifications | `create_notification` is SECURITY DEFINER. Live `has_function_privilege` confirms both anonymous and authenticated execution are now false; system execution remains true. Trigger-driven notifications retain their execution path. |
| High | Unrestricted trust recalculation/private score exposure | The public wrapper rejects a missing identity and other users unless the caller is trust/safety staff. Its internal implementation is not executable by anonymous or authenticated clients. Public seller levels still use `get_public_seller_level`. |
| Medium | Private-message content/identity tampering | Enabled BEFORE UPDATE trigger `guard_message_update` restores `content`, `sender_id`, and `conversation_id` from OLD. Normal `is_read` updates remain possible. This does **not** enforce recipient-only read updates: the existing UPDATE policy still permits either participant. |
| Medium | Conversation participant replacement | Enabled BEFORE UPDATE trigger restores both participants. Live UPDATE policy now has the participant predicate in both USING and WITH CHECK. |
| Medium | AI limits failed open | Both existing handlers return 503 on limit-check errors before model requests. Ten offline executable-handler tests pass: missing auth, invalid sessions, limit failures, exhausted limits, and successful authenticated requests for both endpoints. |
| Low | Other-user AI usage probe | Anonymous/authenticated execution of `ai_usage_count_today` is false; system execution remains true for ai-forum. |

## Order-completion safeguard — applied

**Previously Medium — Order completion lacked server-side authorization.** The approved migration `drizzle/migrations/0004_guard_order_completion.sql` was saved in commit `5a66b39`. Read-only live catalog inspection on November 29, 2026 confirms the SECURITY INVOKER function and enabled BEFORE UPDATE trigger `guard_order_completion` are installed. The function permits completion only by the buyer from `submitted`, or an existing admin from `disputed`, and otherwise raises SQLSTATE `42501`. `orders_participant_update` remains unchanged; the trigger supplements it. The original fee/party guard and notification triggers remain enabled. No orders were modified during verification.

## Corrections to the earlier report

- Anonymous EXECUTE on `log_admin_action` was confirmed, but successful anonymous writes were **not**: its body already checks staff roles. Anonymous execution is now revoked as defense in depth; authenticated execution retains the server-side check.
- `increment_question_answers` and `increment_article_comments` are SECURITY INVOKER, not SECURITY DEFINER. Public execution alone did not prove arbitrary unauthorized writes because table RLS still applies. Both are now unavailable to anonymous/authenticated clients. No current app callers were found. View-counter functions were not changed.
- Ambiguous display-name mentions remain a **hypothetical misdelivery risk**, not a proven privacy exploit. The approved migration did not change mention parsing.
- The previous “Verified OK” wording for profiles, support, appeals, verification, proposals, disputes, payout records, and storage meant static policy/code review, **not** executed cross-user access tests. Do not interpret it as an end-to-end security guarantee.

## Verification actually executed

- Read-only live catalog inspection of function privileges, definitions, message/conversation triggers, and relevant policies.
- Final regression suite including safeguard coverage: 111 passed; 7 isolated-database tests skipped (3 general RLS, 4 order completion).
- Offline tests cover seller delivery, buyer-only completion, rejection before submission, and admin/staff dispute controls. Six startup tests confirm both database suites reject unsafe environments before loading the SDK. These are not live authorization tests.
- Added ten offline AI authorization tests; all passed. Every client and model request is mocked; no private key or actual database access is used by these tests.
- Signed in as a temporary **test user, not your account**: Messages page, new-conversation dialog, and the test user's profile rendered without page runtime errors. No message was sent, and no real user conversation was opened.
- Current preview build log reports `build OK` (November 29, 2026, 05:31:06 UTC). No app source changes, manual build, or dependency installation were performed.

### Not executed / limitations

- No staging database is configured, so cross-user RLS denial and mutation tests remain skipped. This task did not disable the isolation gate or run production RLS tests.
- No end-to-end message send/read, trust recalculation, AI answer generation, or privileged staff operation was exercised against live business data.
- Netlify was not authenticated or redeployed. The database fixes affect the shared backend immediately, but signed-in Netlify flows remain unverified.
- Complete order transition authorization beyond the narrow completion rule remains outside the proposed change; it requires a separately reviewed transition matrix.

## Approved order-completion migration — already applied

Add one BEFORE UPDATE trigger. Existing financial-field guards and policies remain unchanged. Only a buyer may move `submitted` to `completed`; an existing authorized admin may resolve a `disputed` order as completed. This does not grant new table access to staff, change fees, or alter existing rows. Other transitions are unchanged.

```sql
CREATE OR REPLACE FUNCTION public.guard_order_completion()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
    IF (OLD.status = 'submitted' AND (select auth.uid()) = OLD.buyer_id)
       OR (OLD.status = 'disputed' AND
           (select public.has_role((select auth.uid()), 'admin'))) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'order_completion_forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_order_completion
BEFORE UPDATE ON public.marketplace_orders
FOR EACH ROW EXECUTE FUNCTION public.guard_order_completion();
```

**Rollback of this applied change only (not executed):**

```sql
DROP TRIGGER IF EXISTS guard_order_completion ON public.marketplace_orders;
DROP FUNCTION IF EXISTS public.guard_order_completion();
```

Rollback restores the former permissive completion behavior, so use it only for a confirmed compatibility issue. It does not undo any previously approved fix or modify order records.

**Remaining verification blocker:** all four isolated-staging completion tests exist but are skipped because no isolated staging credentials and disposable fixtures are configured. Actual buyer completion, seller denial, unsubmitted-order denial, and admin dispute resolution have not been exercised end-to-end. Netlify signed-in flows also remain unverified; no production permission mutations were used as a substitute.
