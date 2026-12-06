# Phase 13.2 — Points and rewards integrity

Authoritative balance: `profiles.points`, changed only by SECURITY DEFINER triggers/RPCs (check-in, quiz, enrollment, redemption, forum, achievements, challenges). Direct client edits are blocked by `prevent_gamification_updates`; `points >= 0` CHECK. The audit and fixes did not change existing live balances or user records.

## Confirmed findings and resolution (severity-ranked)
1. HIGH — FIXED in migration 0005: redemption stock race. `deduct_points_for_redemption` previously neither locked nor checked the reward row; concurrent requests could exceed stock. It now locks the reward, validates active status/price/stock, and decrements stock atomically with the redemption.
2. HIGH — FIXED in migration 0005: spend race. The balance was read without `FOR UPDATE`; only the `points >= 0` CHECK blocked overdraw. The profile row is now locked before checking and deducting points. Enrollment already locked correctly.
3. MEDIUM — FIXED in migration 0005: check-in date was not enforced server-side. A user could insert past/future dates and farm streak bonuses. `validate_daily_checkin` now accepts only today's UTC date and exactly 5 points.
4. MEDIUM — FIXED in migration 0005: concurrent challenge claims could award twice, expired active challenges were accepted, and anon could execute the RPC. Claims now require authentication, an active challenge in its UTC date window, a profile lock, completed progress, and no prior award.
5. LOW — FIXED in migration 0005: the streak badge trigger sorted before the points trigger, so badges were evaluated one check-in late. The renamed `zz_award_streak_badges_trigger` now runs after points/streak updates.
6. FIXED (code) — Achievement awards did not refresh the navbar/profile balance; the leaderboard showed stale profile points for the current user and recomputed rank after search filtering.

## Verified safe
Duplicate check-ins (unique), quiz retakes (guard + unique), duplicate achievements (unique + ON CONFLICT), enrollment double charge (unique + row lock), and forum_add_points is not client callable. Live aggregates found 0 invalid balances and 0 duplicate check-ins/quiz attempts.

## Verification evidence
- Live catalog inspection confirms reward/profile locks, stock validation, UTC today/fixed-points validation, challenge date/profile/already-awarded guards, and both check-in triggers enabled.
- `complete_challenge` is executable by authenticated users but not anon; the validation trigger function is not executable by either role.
- `bun run verify`: typecheck passed, production build passed, 119 tests passed and 14 staging-only tests skipped.
- Signed-in browser check with a disposable test account confirmed the same real balance (10 points) in the navbar, profile, rewards page, and current-user leaderboard card. No page errors occurred; existing React ref warnings were observed.
- No real check-in, redemption, quiz submission, course purchase, or challenge claim was performed during verification.

## Hypothetical / unresolved risks
- Week/month leaderboards approximate points client-side from public activity tables and do not match trigger amounts exactly (for example check-in values and excluded forum events). Changing the scoring model needs a product decision.
- The points ledger is reconstructed, not a true transaction log.
- Seven database integrity regressions remain skipped until isolated staging credentials and disposable fixtures are available. Offline tests and live definition inspection do not prove concurrent production behavior.

## Migration and rollback
The approved proposal was applied as `drizzle/migrations/0005_points_integrity_13_2.sql`. The original proposal remains in `phase-13-2-proposed.sql`; exact pre-audit definitions and trigger restoration are in `phase-13-2-rollback.sql`. Rollback restores the identified weaknesses and does not undo legitimate points earned or spent after deployment.

Run `tests/security/pointsIntegrity.test.ts` with fresh disposable fixtures on isolated staging to complete concurrency and mutation-flow validation. Never run those fixtures against production.
