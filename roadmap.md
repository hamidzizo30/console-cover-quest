# Game Shelf build roadmap

- [x] Connect the backend and create admin profiles, roles, catalogs, exclusions, and requests.
- [x] Verify the existing admin sign-in, catalog management, and account flows.
- [x] Change the customer flow: selected games + name + phone generate a request QR code.
- [x] Add an admin QR scanner that reads the customer code and saves the request on the admin’s phone.
- Previous cover-enrichment and live-camera/PWABuilder checks are outside the current catalog update.
- GitHub publishing and PWABuilder packaging remain user actions.

## Current catalog update
- [x] Replace PS4 with the uploaded title list and PES Monster cover (211 unique titles).
- [x] Add per-admin editable storage sizes and prices, visible in shared catalogs.
- [x] Test default prices, persistence, and the customer view (temporary test admin and unsigned customer).
- [x] Replace PS3 and Xbox 360 with the uploaded title lists (covers, details, sizes).

## Cover corrections
- [x] Correct the identified mismatched covers and fill missing covers without changing titles, storage, or prices.
- [x] Replace PES 2027 Monster Patch artwork with the newly uploaded image in `public/covers` for Vercel hosting.
- [x] Verify corrected artwork in the catalog and run catalog regression tests.
