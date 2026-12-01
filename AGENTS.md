<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Console game libraries are static JSON in public/data/<console>.json (built offline from the source site + IGDB); covers load from the IGDB image CDN by image_id. Why: thousands of games, no backend needed.
- Lovable Cloud stores admin identities, roles, per-admin availability and scanned requests; public catalog reads remain anonymous. Why: customers never sign in while admin data stays protected.
- Customer request QR codes carry the request payload itself; admins scan and save them. Why: handoff must work without an online customer submission.
- PWA support is manifest-only with no app-shell service worker. Why: PWABuilder packaging is needed, offline caching is not requested and stale game data must not persist.
- Admin request history is kept in localStorage (src/lib/request-history.ts), grouped by day. Why: user wants history stored on the admin's phone.
- Game install sizes (size in GB, sizeSrc=rawg when from RAWG PC storage requirement, else a console/era estimate) are baked into public/data/*.json by scripts/rawg-storage.py using the RAWG_API_KEY secret. Why: RAWG has no console sizes and the catalog stays static.
- Per-admin game values are owner-scoped overrides read through RLS and the catalog-ID public RPC; local-mode values travel in newly generated share links. Why: customers see their admin's values without rewriting shared static game data or GitHub.
