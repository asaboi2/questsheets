# Player Sheets (Mobile-only)

A single-page, mobile-first character sheet that loads a player's data from Airtable by Player ID.

This app now proxies all Airtable requests through a Netlify Function so no secrets are ever shipped to the browser.

## Files

- index.html — App shell, login overlay, and containers
- styles.css — Styling, gradient, spacing, and components to match mockups
- env.js — Public config (table IDs, field names, UI constants). No secrets here.
- api.js — Thin API client with retry/backoff, now calls the Netlify Function
- app.js — UI state, rendering, and interactions
- weapon.svg, armor.svg, item.svg — Gear category icons

Serverless / deployment:
- netlify/functions/airtable.js — Server-side proxy to Airtable (reads secrets from environment)
- netlify.toml — Declares functions directory
- .env.example — Local development variables template

## Environment variables

Set these in Netlify (Site settings → Environment variables) for production. For local dev, copy `.env.example` to `.env` and fill in the values.

Required:
- AIRTABLE_API_KEY=[NEW Airtable Personal Access Token (PAT). Revoke any leaked PATs]
- AIRTABLE_BASE_ID=app4PGFwGSh9NU42a

Recommended:
- AIRTABLE_ALLOWED_TABLES=tblgcivRaSpDUpt3h,tblHozKid6S53egnJ,tblqlJyMerJNEhYGp,tblBL8GVPGfuT6E2t,tbly2RrLxm202Z4Yi

Optional (only if you add webhook handling in a function later):
- AIRTABLE_WEBHOOK_SECRET=[your secret] (not used by current code)

## Run locally (with functions)

This project uses Netlify Functions for Airtable access. Use Netlify CLI to run both the static site and the function locally.

1) Install Netlify CLI (once):
   npm i -g netlify-cli

2) Create a local .env:
   - Copy .env.example → .env
   - Fill AIRTABLE_API_KEY with a valid Airtable PAT (scoped minimally to this base)

3) Start the dev server:
   netlify dev

4) Open:
   http://localhost:8888

Notes:
- api.js auto-targets http://localhost:8888/.netlify/functions/airtable when running on localhost.
- If you see “Server not configured: missing Airtable env vars”, ensure .env is populated and restart netlify dev.

## Deploy

Netlify Functions are NOT deployed when using the “Drag-and-Drop” UI for static sites. Use one of the following methods so functions are packaged:

Option A: Connect Git (recommended)
- Connect your Git repo to Netlify.
- In Netlify → Site settings → Environment variables, set the variables listed above.
- netlify.toml already declares functions = "netlify/functions".
- Commit and push; Netlify will build and deploy site + functions.

Option B: Netlify CLI (manual deploy)
- Authenticate: netlify login
- Create/link a site: netlify init (or netlify link)
- (Optional) Import local env to the site: netlify env:import .env
- Deploy to production:
  netlify deploy --prod
  (Netlify will upload static files and package functions from netlify/functions per netlify.toml)

Drag-and-Drop Limitation:
- Drag-and-Drop only deploys static assets. It does not package or deploy serverless functions.
- If you currently deploy via Drag-and-Drop, switch to Git-connected or CLI deploys.

## Security

- Secrets were removed from the repo and from browser-delivered files.
- env.js contains only public-safe config (table IDs, field names, UI constants).
- The Netlify Function reads your secrets from environment variables and forwards requests to Airtable server-side.
- If any PAT was previously committed, revoke it in Airtable’s Developer Hub and create a new, minimally scoped PAT.

## Login flow

1. On load, a full-screen overlay asks for a Player ID (numeric).
2. On submit:
   - Queries Players table (tblgcivRaSpDUpt3h) with `filterByFormula: {Player ID} = <input>`
   - Reads fields: Player Name, Hero Type (link → tblHozKid6S53egnJ), Edge, Portrait, Special Moves (link IDs), Loadout (link IDs)
   - Expertise: Resolves player's Hero Type link and fetches Expertise via linked relationship from Hero Types (tblHozKid6S53egnJ) to Expertise Library (tblqlJyMerJNEhYGp)
   - Special Moves: Fetches by linked IDs from Special Moves Library (tblBL8GVPGfuT6E2t)
   - Items: Fetches by linked IDs from Items (tbly2RrLxm202Z4Yi)

## UI and interactions

- Hearts — Double-tap/tap interactions with session-only state
- Areas of Expertise — Tap to toggle details
- Special Moves — Tap to expand, double-tap to mark as used; some moves show options
- Gear — Tap to view details, double-tap to reduce Quality

## Troubleshooting

- 404 at /.netlify/functions/airtable on your deployed site:
  - Your deploy did not include serverless functions. Deploy via Git-connected builds or Netlify CLI, not Drag-and-Drop.
- 500 “Server not configured: missing Airtable env vars”:
  - Ensure AIRTABLE_API_KEY and AIRTABLE_BASE_ID are set in Netlify (and/or local .env), then redeploy or restart `netlify dev`.
- CORS errors locally:
  - Use `netlify dev` so the function is served from the same origin (http://localhost:8888).

## License

Prototype for internal/tabletop use.
