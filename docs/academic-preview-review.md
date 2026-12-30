# Academic review: precise scope correction (2026-12-30)
The supervisor asked how the platform prevents earning redeemable points without real learning. He did not ask to remove check-ins, streaks, weekly challenges, reward requests, subscription customization, navigation or statistics cards. This revision restores these prototype flows, including existing point-award code, and distinguishes their current demonstration rules from the proposed academic acceptance rules.

## Supervisor-requested changes
- Remove the unapproved university/telecom partnership strip. No endorsement is asserted.
- Keep stats cards; replace the unsupported $45K/234 and total student population claims with explicit not measured/not enabled states. Other prototype record counts are not verified users.
- Exclude cash-out and bank transfer from academic redemption, mark cash catalogue ideas future-only, retain non-cash demonstration requests. No actual rewards, workspace or payment fulfillment is promised.
- Keep the billing and subscription demo including customization and invoice records; payment methods are illustrative, without real remittance instructions.
- Preserve the demo check-in, streak, weekly challenge and non-cash redemption controls. Existing demo balances and database policy have not been modified.

## Proposed answer to the supervisor (final academic development)
Distinguish engagement recognition (attendance, streaks, badges, voluntary challenges) from credits eligible for redemption. A passed server-validated assessment or a reviewed useful contribution earns eligible credit once. Weekly challenges may qualify only when the underlying action provides verified evidence. No credit from mere visits, check-ins, repetition, unverified likes or self-approval. Establish an event identity, eligibility and thresholds, audited atomic balance and stock, limits, suspicious-activity review, and validated server-side controls. Test failed quizzes, duplicate/replayed submissions, concurrent updates, self-approval and insufficient balance in a disposable staging environment. Do not silently reclassify historical points or alter production data. These criteria are proposed, not implemented by this UI-only PR. Cash-out remains out of scope; non-cash fulfilment depends on agreements and resources.

The cash restriction in this PR is a UI guard only, not server enforcement. Existing demo awards and redemptions remain functioning as before; don't present demo interactions as proof of validated learning or real delivery. Deployment and independent acceptance tests remain to be verified.
