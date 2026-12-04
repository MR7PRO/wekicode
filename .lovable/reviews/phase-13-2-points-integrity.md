# Phase 13.2 — Points and rewards integrity

Authoritative balance: `profiles.points`, changed only by SECURITY DEFINER triggers/RPCs (check-in, quiz, enrollment, redemption, forum, achievements, challenges). Direct client edits are blocked by `prevent_gamification_updates`; `points >= 0` CHECK. No live balances or rows were changed.

## Confirmed (severity-ranked)
1. HIGH — Redemption stock race: `deduct_points_for_redemption` neither locks nor checks the reward row; concurrent requests can exceed stock (decrement is skipped silently at 0).
2. HIGH — Spend race: balance read without `FOR UPDATE`; protected only by the `points >= 0` CHECK (blocks overdraw, but error path is unclean). Enrollment already locks correctly.
3. MEDIUM — Check-in date not enforced server-side: insert policy only fixes points=5; a user can insert past/future dates and farm streak bonuses (unique per date only).
4. MEDIUM — Concurrent challenge claims: `complete_challenge` reads progress without lock and can award twice; also accepts expired challenges (5 expired still active) and is executable by anon (returns error, no award).
5. LOW — Streak badge trigger name sorts before points trigger, so badges are evaluated one check-in late.
6. FIXED (code) — Achievement award did not refresh navbar/profile balance; leaderboard showed stale profile points for current user and recomputed rank after search filtering.

## Verified safe
Duplicate check-ins (unique), quiz retakes (guard + unique), duplicate achievements (unique + ON CONFLICT), enrollment double charge (unique + row lock), forum_add_points not client callable. Live aggregates: 0 invalid balances, 0 duplicate check-ins/quiz attempts.

## Hypothetical / unresolved
- Week/month leaderboard approximates points client-side from public activity tables (does not match trigger amounts exactly, e.g. check-in 2 vs 5, forum events excluded) — needs a product decision.
- Points ledger is reconstructed, not a true transaction log.
- Signed-in display consistency not browser-verified (no test session); staging tests (7) skipped.

## Proposal
`phase-13-2-proposed.sql` (not applied) + `phase-13-2-rollback.sql` (exact pre-audit definitions). Validate with `tests/security/pointsIntegrity.test.ts` on isolated staging first.

## Applied
Migration 0005_points_integrity_13_2 applied 2026-12-03 with approval; rollback in phase-13-2-rollback.sql (also restores anon execute on complete_challenge if needed).
