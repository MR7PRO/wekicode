# Phase 13.1 — Finish security audit

- [x] Confirm the approved authorization migration is applied and saved in history.
- [x] Add and run offline regression tests for the AI fail-closed fix.
- [x] Verify signed-in page availability as a test user and document remaining verification limits.
- [x] Correct the audit report with actual permission and trigger evidence.
- [x] Confirm and save the approved buyer-only completion migration and run offline regression tests.
- [ ] Execute four order-completion authorization flows in isolated staging (blocked: dedicated staging credentials and disposable order fixtures unavailable; signed-in Netlify verification also remains unperformed).

# Phase 13.2 — Points and rewards integrity

- [x] Inspect authoritative earning/spending functions, policies, constraints, and leaderboard calculations.
- [x] Fix confirmed code-only problems and add focused offline regression tests.
- [x] Apply the approved integrity migration (0005) and verify its live definitions, triggers, and grants.
- [x] Confirm a signed-in disposable test account shows the same balance in the navbar, profile, rewards, and leaderboard without changing balances.
- [x] Run full verification: typecheck and build passed; 119 tests passed, 14 staging-only tests skipped.
- [x] Finalize the severity-ranked report, validation evidence, and rollback plan.
- [ ] Execute seven points-integrity database regressions in isolated staging (blocked: dedicated staging credentials and disposable fixtures unavailable).
