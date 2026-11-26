# Console Cover Quest — Game Shelf

A mobile-first console game catalog with an admin “before page”, per-admin QR catalogs, availability controls, and customer game requests.

The app is PWA-ready for [PWABuilder](https://www.pwabuilder.com/): it ships a web app manifest, app icons, and a production service worker that caches the app shell and static game libraries.

## Live app / PWABuilder URL

Use this stable HTTPS URL, which is also set as the GitHub repository homepage:

**https://game-catalog-eight-inky.vercel.app/**

PWABuilder manifest: `https://game-catalog-eight-inky.vercel.app/manifest.webmanifest`

A static GitHub Pages build is committed in `docs/`; regenerate it with `npm run build:pages`. The repository owner can publish it at `https://hamidzizo30.github.io/console-cover-quest/` by enabling GitHub Pages for the `docs/` folder (or by installing the example workflow in `.github/deploy-pages.example.yml`). The GitHub App token used by this session cannot toggle Pages or push workflow files, so the Vercel URL above is the live link to use now.

## What was built

### Admin side

- `/` is the private admin sign-in page.
- Preinstalled account: **Djamal / 0102** (documented here for the owner; it is not displayed on the sign-in screen).
- Admins can create more username + password accounts from **Accounts**.
- Admins can change their password, including the preinstalled one.
- `/admin` has four sections:
  - **Library**: open PS5, PS4, PS3, PS2 and Xbox 360 folders, search/filter games, and hide or show each game. Hidden games never appear in that admin’s QR catalog.
  - **QR code**: each admin has a unique catalog link and QR code. Copy, preview, or download it as PNG.
  - **Requests**: new requests show the date, time, customer name, phone, and a list of requested games. Cloud mode also supports browser notifications and live updates.
  - **Accounts**: create admins and change your password.

### Customer side

- QR links open `/c/<catalog-id>` directly. They do **not** show the login screen.
- The public home page shows console folders.
- Only games the admin left available are visible.
- Each game card has a small **+** button; the game detail view also has **Add to request**.
- A cart bar holds up to 50 games across folders.
- Checkout asks for a name and phone number, then sends the request.
- Cloud mode writes through the validated `submit_game_request` database function. The admin’s dashboard receives the alert.
- Local preview mode stores the request on the device and offers SMS/share fallback. A notification number can be set in the QR tab.

## Cloud backend

The repository already includes the Supabase/Drizzle migration for:

- `profiles`, `user_roles`, `shared_catalogs`
- `game_exclusions`
- `game_requests`, `request_items`
- `submit_game_request` RPC and row-level security policies

When Lovable Cloud / Supabase is connected and `SUPABASE_SERVICE_ROLE_KEY` is available to server functions, the app uses secure cloud mode:

1. `bootstrapFirstAdmin` creates **Djamal / 0102** only while no admin role exists. It never resets an existing admin’s password.
2. Admin authentication uses username-only sign-in. Supabase receives a derived long secret, so the requested four-digit `0102` PIN works even with Supabase’s password-length rules.
3. Admin account creation, availability changes, request reads, and read-status updates are protected server functions. The service-role key is never exposed to the browser.
4. Public QR catalogs read only the shared catalog and hidden-game rows. Requests are written through the RPC, which rechecks hidden games and validates input.
5. New requests appear in the admin dashboard through Supabase Realtime and a polling fallback.

Apply the existing database migration in Lovable/Supabase before using cloud mode. Keep public signups disabled if your Supabase project enables them.

### Automatic local preview fallback

If the cloud backend or service-role key is unavailable, the app still works for demos:

- The Djamal account, extra admins, hidden games, and requests are saved in browser storage.
- Local QR codes embed the current hidden-game state in a compact URL payload.
- Regenerate the QR after changing availability in local mode.
- Cross-device cloud notifications are not available in local mode; use the SMS/share fallback or connect the backend.

## PWA / PWABuilder

Included assets:

- `public/manifest.webmanifest`
- `public/sw.js`
- `public/offline.html`
- `public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon-180.png`

The service worker registers only in production builds. It precaches the app shell, all five game JSON files, and icons. Authentication, server functions, QR `share` payloads, and request submissions always bypass the cache.

To package with PWABuilder:

1. Open PWABuilder and enter `https://game-catalog-eight-inky.vercel.app/`.
2. Review the detected manifest/icons and generate the desired package.
3. Generate QR codes from that same deployed origin so scanned links open the public app URL.

A GitHub repository alone is not a PWA URL; PWABuilder needs the deployed HTTPS site. The GitHub Pages build in `docs/` uses hash routing and relative manifest/service-worker paths, so it also works under the `/console-cover-quest/` subpath once Pages is enabled.

## Game data

Static libraries live in `public/data/<console>.json`. PS4 contains the full catalog built from the original source. PS5, PS3, PS2, and Xbox 360 have starter lists so every folder is usable; replace those JSON files with full catalogs when data is available. Covers load from the IGDB image CDN by `cover` image ID.

## Development

```sh
npm install
npm run dev
npm run build
npm run lint
npm test
```

Routes:

| Route           | Purpose                                                          |
| --------------- | ---------------------------------------------------------------- |
| `/`             | Admin sign-in                                                    |
| `/admin`        | Admin dashboard                                                  |
| `/c/$catalogId` | Public QR catalog                                                |
| `/console/$id`  | Legacy link; redirects instead of exposing an unfiltered catalog |

## Lovable

This project was originally created with [Lovable](https://lovable.dev).

**Legacy Lovable prototype**: https://console-cover-quest.lovable.app

**Live app**: https://game-catalog-eight-inky.vercel.app/

Continue in the [Lovable editor](https://lovable.dev/projects/3d4339ba-74b8-4588-b1f2-cd8662a4da6a) if desired. Commits pushed to the connected branch sync back into Lovable.
