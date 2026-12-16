# Personal Anesthesia Practice Logbook

An offline-first Progressive Web App for anesthesiologists to record and analyse their clinical activity: ICU visits, operating-room cases, and non-operating-room anesthesia procedures.

Status: first functional offline-first release in development. The app includes local ICU, OR and non-OR recording, aggregate counts, dashboard statistics, reports, bilingual settings, portable JSON backup/restore, and a PWA shell with GitHub Pages deployment workflow. Older encrypted backups remain restorable. Automated browser tests exercise entry, reports, manifest and offline reload.

## Principles

- All data stays on the device, in IndexedDB. There is no backend, no account and no analytics.
- Patient data is optional and minimal. JSON backups are unencrypted and must be kept private. Exports contain aggregates by default.
- Persian and English, Jalali and Gregorian calendars, light and dark themes.

## Planned stack

React, TypeScript (strict), Vite, Tailwind CSS, shadcn/ui, Dexie.js (IndexedDB), Recharts, React Hook Form with Zod, i18next, Vite PWA plugin with Workbox, Vitest, Playwright, GitHub Actions, GitHub Pages.

## Documentation

- [Architecture and database schema](docs/architecture.md)
- [User guide and privacy notes](docs/user-guide.md)

## Run and publish

Use Node 22 or later: `npm install`, `npm run typecheck`, `npm test`, `npm run build`. `npm run dev` starts the Vite development server. The GitHub Pages workflow builds the static app under `/personal-anesthesia-logbook/` and deploys it when a change reaches `main`. Enable **Settings → Pages → Build and deployment → GitHub Actions** once in the repository. GitHub Pages serves the site publicly; the app bundle contains no user records, and clinical data remains in each browser's local IndexedDB.

## Repository layout

```
src/          application source
public/       static assets (icons, fonts)
tests/        unit, repository, migration, backup and end-to-end tests
docs/         architecture, schema, backup format, user guide
.github/      CI and Pages deployment workflows
```

## Privacy

Do not commit personal data, backups, exports or environment secrets. The `.gitignore` excludes the common patterns (`*.plbackup`, `anesthesia-logbook-*.json`, `/exports/`, `.env*`), but review every commit before pushing.

## License

MIT. See [LICENSE](LICENSE).
