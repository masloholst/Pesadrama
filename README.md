# PesaDrama

**PesaDrama** is a private, offline-first journal for weight measurements, food, drinks, sleep, and notes. The journal works entirely on the device. Signing in is optional and syncs it between devices through a cloud database. There is no analytics or advertising.

## Requirements

- Node.js 20.19+ or 22.12+
- npm

## Local development

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. The interface is English with a dark theme; journal entries are recognized in English, Russian and Spanish. You can start journaling without setting a goal.

## Tests and production build

```sh
npm test
npm run build
npm run preview
```

`npm run build` runs the TypeScript project checks and creates the static production site in `dist/`. The Vite PWA plugin generates the web manifest and service worker. HTTPS (or localhost during development) is required for service worker installation.

## Data, privacy, and backups

Messages, tags, settings, measurements, and sleep sessions use IndexedDB through Dexie. Without an account nothing is sent to a server and data is tied to this browser profile. After signing in, messages, tags and settings are synchronized through Supabase; setup is described in [docs/SUPABASE.md](docs/SUPABASE.md). Clearing browser/site data or uninstalling the PWA may remove the local database.

Use **Settings → Data → Export JSON** for a full backup, or CSV for message text and timestamps. Import accepts the versioned JSON backup and merges records by ID, avoiding duplicates. Export a backup before clearing site data or changing devices. The app is a personal journal, not a medical tool.

## Deploying to GitHub Pages

The workflow `.github/workflows/deploy.yml` tests, builds and publishes the site on every push to `main` (or manually from the Actions tab).

1. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Push to `main`. The site appears at `https://<user>.github.io/<repository>/`.

The build reads the public path from `BASE_PATH` (the workflow sets `/<repository>/`; default `/`). Browser data is tied to the site address: when moving to another host or domain, export a JSON backup on the old address and import it on the new one.

## Deploying with GitHub and Cloudflare Pages

The app is a static Vite site and needs no server-side runtime:

1. Create a GitHub repository and push this project to it. Do not commit `node_modules`, `dist`, secrets, or personal diary data.
2. In Cloudflare, choose **Workers & Pages → Create → Pages → Connect to Git** and select that repository.
3. Use `npm run build` as the build command and `dist` as the output directory. Set the Node version to a supported version listed above.
4. Deploy and verify the `pages.dev` URL over HTTPS. Cloudflare Pages can build subsequent Git pushes automatically.
5. The requested `pesadrama.pages.dev` name is not reserved by this source project; availability is determined by Cloudflare during project creation. Do not publish without reviewing and confirming the repository and deployment settings.

Vite's SPA fallback is provided by the generated service worker. New versions install automatically at launch or when the app goes to the background, never while there is unsaved input.

## Installing on phones

- **iPhone/iPad:** open the HTTPS site in Safari → Share → Add to Home Screen.
- **Android:** open the HTTPS site in Chrome → menu → Install app (or Add to Home screen).

## Notes

- Without an account, data is stored only locally and is not backed up automatically. Export backups regularly.
- The project is free software, but a hosting provider may process technical visit information as described in its own privacy terms.
- The app does not fetch external fonts, analytics scripts, or paid APIs; the production assets are cached for offline use after the first successful load.
