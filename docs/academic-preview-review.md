# Academic preview: acceptance and integrity
Date: 2026-12-30

This change adjusts presentation only; existing production data and SQL are unchanged. 
The prototype is not evidence of registered partnerships, paid transactions or actual enrolment population. The public-facing partner strip, unverifiable headline counters and payment solicitation have been removed. Non-cash reward examples remain visibly illustrative. Daily check-in and reward redemption controls are paused, not claimed to be secure server-side.

## Before enabling new reward transactions
- Establish an isolated staging database using the repository's RLS gate and disposable fixtures. Do not run these tests against production.
- Separate non-redeemable engagement (check-in, streak, badge, activity score) from redeemable learning/contribution credit; do not silently reclassify historical balances.
- Change daily check-in validation and award functions together: track attendance and badges with no redeemable balance mutation. Remove streak bonuses from the redeemable ledger. Review weekly challenge, enrolment, article, answer, quiz and project award paths for equivalent policy.
- Authorize verified completed assessments and useful reviewed contributions on the server. Reject failed/repeated assessments, self-approval, direct forged point writes, repeated event IDs, and unauthenticated requests.
- Verify atomic/idempotent balance and stock on concurrent redemption; deny cash, transfer, cash-out, unapproved catalogs and client-supplied cost. Keep redeemable transactions disabled until acceptance.
- Validate read access, public-profile opt-in, private histories, audit records, interruption/reconnection and duplicate retry scenarios. Existing data is not altered without a separately reviewed migration plan.
- Run typecheck, unit, browser and isolated RLS/concurrency tests; report measured results rather than implying success. A peer reviewer approves the acceptance evidence before production activation.
- Regenerate appendix screenshots after deployment and remove identifiers, numeric demo metrics and any apparent unapproved endorsement; use captions distinguishing prototype from verified operation.
