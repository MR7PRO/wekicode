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

Run `bun run test -- tests/security/pointsIntegrity.test.ts --maxWorkers=2` on staging to validate
applied migration `0005_points_integrity_13_2`. Missing optional fixture IDs skip those tests;
wrong fixture values fail. Date, immediate-badge, and duplicate-day tests require the baseline
accounts. Seven skips are **not** evidence that redemption concurrency, dates, badges, or duplicate
claims behave safely under concurrent production requests.

Also validate repeated solution selection, expired challenge claims, purchase/redemption races,
streak milestones (7 days = base 5 + bonus 25), and period leaderboard visibility with two
different users before considering the full integrity audit resolved. Those scenarios remain
unexecuted, not silently passed. The approved proposal is applied as migration 0005; the original
review SQL and exact rollback remain under `.lovable/reviews/` for audit history.

## Phase 14.1 — Real community workflow coverage

This phase changes tests/documentation only, inside this draft. No application UI, policies,
database structures, production accounts, live balances or dependencies were changed.

### Coverage matrix and actual results

| Workflow / guarantee | Executed offline evidence | Prepared real-database / Playwright evidence | Current status |
|---|---|---|---|
| Disposable A/B authentication | Environment rejects real/unsafe accounts | Real password authentication; assert A/B are distinct non-moderators | Database and browser runs skipped |
| A completes onboarding | Real hook saves only A, refreshes shared profile; rejection/signed-out paths | Read saved preferences, cross-user update denial; six-step browser flow | Hook passed; persistence/UI unverified |
| Question creation and tags | Existing API links selected tags after topic insert; failed insert stops linking | B discovers exact unique question; tag association readback; browser selects tag | API passed; database/UI unverified |
| Private bookmarks | Existing API add/remove identity scoping | Own bookmark readback, B cannot read/forge A's bookmark | API passed; RLS/UI unverified |
| B replies and votes | Reply payload/no client points; repeated same-direction vote toggles | Persist reply/vote, reject forged ownership and duplicate vote; score 1 / reply count 1 | API passed; server/UI unverified |
| A accepts a valid reply | Existing server RPC used; denial propagated | B denied acceptance; A accepted; solved status/reply reference readback | API passed; server/UI unverified |
| Server reputation | No client-side award in create/reply/vote paths | Exact deltas: A +2 topic, +5 B upvote; B +3 reply, +15 accepted solution | Server deltas unverified |
| Permitted notifications | Recipient-filtered hook, account switch, query invalidation, distinct channels and cleanup | B sees only its solution notice for this topic; A sees reply notice; cross-user read/update and forged INSERT denied | Hook passed; notification RLS unverified |
| Report and authorized moderation | API records pending reporter/reviewer; server denial propagated | B reports via public authenticated API; moderator reads/reviews/locks; B cannot moderate/review/reply after lock; moderator UI action/readback | API passed; moderator workflow unverified |
| Realtime | Existing hook subscription and callback exercised with mocked transport | Browser WebSockets deliberately blocked; no actual delivery or WebSocket authorization claim | Mocked hook passed; live transport unverified |
| Mobile | No styling/snapshot assertions | Pixel 7 runs full member/moderator flows; overflow and heading bounds checked after real controls are used | Both mobile runs skipped |
| Startup safety | Both new database-backed entry modules reject unsafe config before SDK load | Same origin-bound no-redirect SDK fetch; isolated loopback UI and browser network confinement | Offline startup regressions passed |

Actual commands/results in this draft:
- Focused Vitest: `bun run test -- tests/unit/communityApi.test.ts tests/components/communityHooks.test.tsx tests/security/communityEnv.test.ts tests/security/rlsStartup.test.ts tests/integration/communityWorkflow.test.ts --maxWorkers=2`:
  **37 passed, 7 skipped**. Includes 9 existing startup checks and 28 new offline regressions.
- Full offline suite: `bun run test -- --maxWorkers=2`: **147 passed, 21 skipped**.
  The skips are 7 new community database tests and the 14 existing staging-only tests.
  Existing React Router future-option warnings are non-failing.
- Playwright (final recheck): `E2E_BASE_URL=http://localhost:8080 bun run test:e2e -- e2e/community/workflow.spec.ts --workers=1`:
  **4 skipped**, zero authenticated browser workflows executed (2 desktop, 2 mobile).
  An earlier two-worker skip-only check also reported four skips; configured runs require one worker.
- Preview build diagnostics inspected after edits: **build OK**. No manual app build or
  typecheck was run; the platform supplies build diagnostics.

There are **no real workflow passes** to claim here: `RLS_TEST_URL`, A/B credentials and
community fixture IDs are not configured in this draft. Infrastructure or credentials from
another staging draft are not automatically available here. No service-role credential was
used, no test user was created through privileged APIs, and no production access occurred.

### Isolated fixture requirements

1. Use only this draft's separate data or a manually verified isolated staging environment
   with the current app structure. Never point tests at the production project, copy real
   accounts, or supply a service-role key. The test runner refuses partial/unsafe configuration.
2. Provision two confirmed, disposable ordinary accounts with unique test-marked emails, as
   required by the existing `RLS_*` gate above. A starts with `onboarding_completed=false`,
   empty `preferred_tracks`, no invite code and no existing community activity; B is a distinct
   ordinary user. Use fresh accounts for each verification batch and no other sessions on them.
   Authentication is used rather than signup to avoid real email delivery. Signup/email
   confirmation itself is outside this phase's executed coverage.
3. Provide one active test forum and an existing test tag; set their UUIDs in
   `RLS_COMMUNITY_FORUM_ID` and `RLS_COMMUNITY_TAG_ID`. Tests verify both exist instead of
   accepting empty queries as passes. The onboarding feature must be enabled in staging.
   If example rows are needed, maintain them in `db/seed.sql` and apply it transactionally;
   this phase does not create or copy any example rows or credentials.
4. Optional but required for the complete moderation workflow: provision a third disposable
   account with the existing moderator role and set `RLS_COMMUNITY_MOD_EMAIL` /
   `RLS_COMMUNITY_MOD_PASSWORD`. These credentials pass the same account/environment gate;
   the tests verify the role but never grant it. Missing moderator credentials skip only
   the moderation test; malformed/duplicate credentials fail before the SDK loads.
5. With base RLS credentials valid, missing forum/tag IDs skip the community suites;
   malformed IDs fail fast. With no `RLS_*` configuration at all, all real workflows skip.
   Keep credentials outside tracked files and out of command output/artifacts.

### Running against staging safely

Database: `bun run test -- tests/integration/communityWorkflow.test.ts --maxWorkers=1`.
The suite is sequential because later assertions require its exact prior workflow result;
failed prerequisites fail subsequent checks, never turn empty data into success.

Browser: use a loopback UI configured to call **the same validated test backend** and its public
key. Do not reuse a production build or change the ordinary app client to point at production.
Set `E2E_BASE_URL=http://localhost:8080` (or another bare loopback origin),
`E2E_COMMUNITY_ISOLATED=true` plus the same RLS/forum/tag/moderator variables, then:
`bun run test:e2e -- e2e/community/workflow.spec.ts --workers=1`.
Do not run database and browser suites simultaneously on these shared accounts.
The browser suite refuses multiple workers before SDK access, serializes its tests and disables
retries. Desktop and mobile therefore cannot race over the same balances/preferences.

Browser requests are confined to the loopback app's assets and the exact validated
auth/database origin. Backend redirects are rejected; unrelated backend calls fail, not reroute
to live data. AI/function requests return mocked failures, third-party requests are blocked and
WebSockets are closed. Analytics/auth external services are not allowed to leave the test.
Password entry and session traffic are never saved in traces, video or automatic failure
screenshots; explicit screenshots occur only after authenticated workflow completion.

### Cleanup and honest limitations

- Every question uses `community-test-<random UUID>`. Cleanup targets its exact ID, author
  and unique title; cascades remove its replies/votes/bookmarks/tags/reports. Topic-linked
  notifications are deleted only within each authenticated recipient's scope. Preferences
  are restored from the test account's own initial values. No broad deletes or balance resets.
- Failed assertions still attempt cleanup, including finding a just-created question by its
  unique author/title. A hard process crash may leave fixtures. Discard the disposable accounts
  and draft after verification; earned reputation and unlinked upvote notifications can remain
  because rolling back unrelated account state is unsafe. Repeated runs require fresh accounts.
- The moderator E2E report is prepared through B's public authenticated API. **Confirmed
  existing UI gap:** `src/pages/TopicDetail.tsx`'s report button only calls a toast and does not
  create a report. Report submission through that button is not claimed as covered or working;
  no unrelated UI was modified. `createReport` and moderator review paths are covered separately.
- Topic vote buttons and selectable tag badges lack accessible control names/roles. Browser
  selectors use the existing rendered icon and exact tag text without changing the UI.
- **Source-level risk, not staging-confirmed:** the checked-in `mark_forum_solution` function
  awards +15 on each call without a repeat guard. This phase verifies one valid acceptance;
  repeated acceptance, live deployed definitions and concurrent awards remain unverified.
- Actual Realtime delivery, WebSocket RLS, signup email confirmation, notification ordering under
  concurrent delivery, disabled-onboarding behavior and physical-device touch/keyboard behavior
  remain unverified. Passing mocked hooks does not validate server authorization.
