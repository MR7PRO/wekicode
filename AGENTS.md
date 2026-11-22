# Test architecture

- RLS tests must validate isolated configuration before importing the database SDK and route every request through an origin-bound, no-redirect fetch guard; this prevents accidental production access.

- Keep the navbar notification entry unified across local activity and forum notifications so both sources remain accessible without duplicate bells.

- Render the welcome experience at `/` regardless of auth state; host the existing signed-in community experience at `/forums` to keep navigation destinations distinct.
- Use segment-boundary matching for active navbar sections so detail pages retain their parent highlight without marking home active.