# Test architecture

- RLS tests must validate isolated configuration before importing the database SDK and route every request through an origin-bound, no-redirect fetch guard; this prevents accidental production access.

- Keep the navbar notification entry unified across local activity and forum notifications so both sources remain accessible without duplicate bells.

- Render the welcome experience at `/` regardless of auth state; host the existing signed-in community experience at `/forums` to keep navigation destinations distinct.
- Use segment-boundary matching for active navbar sections so detail pages retain their parent highlight without marking home active.

- AI authorization regression tests execute the existing handlers in an isolated VM with mocked clients and fetch, so no database or AI network access occurs.

- Points concurrency regressions use disposable isolated fixtures and the existing RLS gate before SDK import; this protects live balances and stock.
- Unapproved integrity SQL stays in review files, outside migration directories; this prevents accidental deployment before explicit approval and staging validation.
- Community database and browser workflows share the RLS startup gate, use exact run-owned cleanup, and disable browser credential recordings; this protects live accounts and keeps results honest when fixtures are unavailable.