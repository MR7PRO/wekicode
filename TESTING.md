# Testing WekiCode

## Commands
| Command | What it does |
|---|---|
| `bun run test` | Unit + component tests (Vitest, jsdom) |
| `bun run test:watch` | Watch mode |
| `bun run test:coverage` | Coverage for `src/lib` and trust components |
| `bun run test:e2e` | Playwright smoke suite (desktop + `@mobile`) |
| `bun run typecheck` | TypeScript check |
| `bun run verify` | typecheck + tests + build |

## Layout
- `src/test/` – setup (global backend mock), `renderWithProviders`, deterministic factories.
- `tests/unit/` – pure logic: leveling, SEO, feature flags, order state machine, fees, reviews, trust scoring.
- `tests/components/` – trust badges.
- `tests/security/rls.test.ts` – real RLS checks, **skipped** unless an isolated backend is configured.
- `e2e/` – public, SEO, PWA, protected-route and 404 smoke tests.

## Isolation rules
- The backend client is mocked globally in `src/test/setup.ts`; unit tests cannot reach the network.
- No real emails, push, payments, AI calls or identity checks are made.
- RLS tests use the anon key + real user sessions only, never a service role, and refuse to run against production.
  Set `RLS_TEST_URL`, `RLS_TEST_ANON_KEY`, `RLS_USER_A_EMAIL/PASSWORD`, `RLS_USER_B_EMAIL/PASSWORD`.
- The database remains the authority; client rule modules (`orderState`, `reviewRules`, `trust/scoring`) only mirror it.

## Bug severity
P0 security/data leak or payment integrity · P1 core flow broken · P2 degraded feature · P3 cosmetic.


## Staging environment for RLS tests

RLS tests run only against a dedicated, isolated backend (never production). A safety gate
(`tests/security/rlsEnvGate.ts`) runs at module load, before any client is created:
- No `RLS_*` vars set → suite is **skipped**.
- Partial or unsafe config → the file **fails immediately** with the reasons.

Setup:
1. Manually create a separate staging backend and apply the same migrations; never copy production users or data. No infrastructure is provisioned by these tests.
2. Create and confirm two non-admin test users with valid emails and a distinct `rls`, `test` or `staging` marker in the local part (for example `a+rls@example.test`). Use dedicated passwords of at least 8 characters. Seed test-only support tickets for user A if checking cross-user visibility.
3. Export:
   `RLS_TEST_ENV=staging` (or `local`/`test`), `RLS_TEST_ISOLATED=true`, `RLS_TEST_PROJECT_REF`,
   `RLS_TEST_URL`, `RLS_TEST_ANON_KEY` (publishable/anon key only),
   `RLS_USER_A_EMAIL`, `RLS_USER_A_PASSWORD`, `RLS_USER_B_EMAIL`, `RLS_USER_B_PASSWORD`.
4. Run `bunx vitest run tests/security`.

The gate rejects: the production project ref/hosts, the app's own backend URL/key, any
`service_role`/secret key, a service-role key present in the environment, and non-test accounts.

Hosted URLs must be the exact HTTPS backend origin matching `RLS_TEST_PROJECT_REF`; local tests
require a loopback HTTP(S) origin and `RLS_TEST_PROJECT_REF=local`. Paths, embedded credentials,
query strings and fragments are rejected. Anon JWTs require role `anon`, a future expiry and a
matching hosted project ref; unknown key formats are rejected. Publishable key ownership and
whether a backend really is isolated must be verified manually before setting the isolation flag.
No credentials are printed by the gate. Keep them out of source control.

The SDK loads only after validation, and every request is restricted to the validated origin's
auth/database endpoints with redirects disabled. The ordinary application client stays mocked.
With no staging available, run only `bun run test tests/security` with all `RLS_*` variables unset:
offline gate tests execute; all three database RLS tests skip. Passing gate tests are **not** evidence
that live RLS policies pass. No real email, notification, payment, AI or identity flow is exercised.

## Order completion authorization

`tests/security/orderCompletion.test.ts` uses the same fail-fast isolation gate and guarded fetch.
With no staging it skips all four database tests; it never tests permissions against production.
In isolated staging only, seed four distinct test orders with user A as buyer and non-admin user B
as seller: two `submitted`, one `pending`, and one `disputed`. Set their UUIDs in
`RLS_ORDER_BUYER_SUBMITTED_ID`, `RLS_ORDER_SELLER_SUBMITTED_ID`, `RLS_ORDER_PENDING_ID`,
and `RLS_ORDER_DISPUTED_ID`. Missing fixture IDs skip the corresponding tests; wrong fixture
ownership or starting status fails rather than allowing an empty-data pass.

For dispute resolution, manually provision a third dedicated test admin and set
`RLS_ORDER_ADMIN_EMAIL` and `RLS_ORDER_ADMIN_PASSWORD`. Its credentials pass the same validation
before the SDK loads. No service-role credentials or automatic role assignments are used.
Missing admin credentials skip that test. Apply the completion migration to staging first.
The successful tests actually complete their staging fixtures and run normal order triggers;
reseed disposable fixtures before another run. Never use real users/orders or production data.

## Points and rewards integrity (Phase 13.2)

Offline regressions: `bun run test -- tests/components/achievementBalance.test.tsx tests/components/leaderboardIntegrity.test.tsx tests/security/rlsStartup.test.ts --maxWorkers=2`.
They exercise existing hooks/pages with mocked clients: achievement awards refresh the shared
profile, the current-user ranking uses queried points rather than a stale profile, and search
preserves the original rank. No scoring engine or parallel balance is introduced.

`tests/security/pointsIntegrity.test.ts` contains seven real-database regressions, all skipped
without isolated staging. It uses the same pre-SDK safety gate and origin-bound no-redirect
fetch. Configure the staging variables above, never application/production credentials.
Use new disposable fixtures for every run; successful tests consume stock, spend points,
record check-ins, submit a quiz, and claim a challenge in **staging only**.

Fixture contract (manually seed only in isolated staging; never copy live users):
- User A: starting balance 100, `current_streak=2`, `last_checkin_date` yesterday UTC,
  no `streak_3` badge, no check-in today/future. User B: starting balance 30, streak 0,
  no check-in today. These balances already include seeded historical events; seed them once,
  do not reset real balances. Use a fresh disposable environment when repeating tests.
- `RLS_POINTS_STOCK_REWARD_ID`: active reward, cost 20, stock 1, no prior redemptions.
- `RLS_POINTS_SPEND_REWARD_ID`: a different active reward, cost 20, stock NULL,
  no prior redemptions. Two concurrent purchases from balance 30 must leave 10 and one row.
- `RLS_POINTS_QUIZ_ID`: one question, correct answer index 0, 10 points; no prior attempt by A.
  A repeated submission must award exactly 10 once.
- `RLS_POINTS_CHALLENGE_ID`: active in today's UTC window, reward 25, type `answers`,
  target 1; seed one eligible answer by A within that window, with no prior awarded progress.
  Include any answer-trigger points in A's initial 100. Concurrent claims must award 25 once.

Run `bun run test -- tests/security/pointsIntegrity.test.ts --maxWorkers=2` on staging before
and after the approved proposal. Missing optional fixture IDs skip those tests; wrong fixture
values fail. Date, immediate-badge, and duplicate-day tests require the baseline accounts.
Several tests intentionally fail against the current confirmed vulnerable configuration;
do not change assertions to make that configuration pass. Seven skips are **not** evidence
that redemption concurrency, dates, badges, or duplicate claims are safe in production.

Also validate repeated solution selection, expired challenge claims, purchase/redemption races,
streak milestones (7 days = base 5 + bonus 25), and period leaderboard visibility with two
different users before considering the full integrity audit resolved. Those scenarios remain
unexecuted, not silently passed. Review-only SQL and rollback are under `.lovable/reviews/`;
they are deliberately outside migration directories and have not been applied.
