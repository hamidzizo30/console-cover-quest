# Game Shelf build roadmap

- [x] Use the existing secure backend schema for admin profiles, roles, shared catalogs, game exclusions, and requests.
- [x] Add username-only admin sign-in and a preinstalled Djamal / 0102 admin account.
- [x] Build admin pages for game availability, per-admin QR sharing, request alerts, and admin account creation.
- [x] Build public QR catalog pages with filtered games, a request cart, and name/phone checkout.
- [x] Add the web app manifest, icons, offline page, and service worker for PWABuilder.
- [x] Add a local preview fallback so the full flow remains usable before cloud secrets are configured.
- [x] Test share payloads, local accounts, routing, request rules, admin access, QR browsing, checkout, lint, and the production build.
- [x] Push the finished changes to the current GitHub branch; PWABuilder packaging uses the stable deployed HTTPS URL `https://game-catalog-eight-inky.vercel.app/`.
- [x] Commit a static GitHub Pages build in `docs/` with hash routing and a deployment workflow example.
