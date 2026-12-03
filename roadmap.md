# Phase 13.1 — Finish security audit

- [x] Confirm the approved authorization migration is applied and saved in history.
- [x] Add and run offline regression tests for the AI fail-closed fix (106 total tests passed; 3 staging RLS tests skipped).
- [x] Verify signed-in page availability as a test user and document remaining verification limits.
- [x] Correct the audit report with actual permission and trigger evidence.
- [x] Confirm and save the approved buyer-only completion migration and run offline regression tests.
- [ ] Execute four order-completion authorization flows in isolated staging (blocked: dedicated staging credentials and disposable order fixtures unavailable; signed-in Netlify verification also remains unperformed).

# Phase 13.2 — Points and rewards integrity

- [x] Inspect authoritative earning/spending functions, policies, constraints, and leaderboard calculations.
- [x] Fix confirmed code-only problems and add focused offline regression tests.
- [ ] Apply integrity migration and run staging tests (waiting on approval and isolated staging credentials; signed-in display check also pending).
- [x] Produce severity-ranked evidence, proposed database migration and validation/rollback plan; do not apply without approval.
