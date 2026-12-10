# Personal Anesthesia Practice Logbook

An offline-first Progressive Web App for anesthesiologists to record and analyse their clinical activity: ICU visits, operating-room cases, and non-operating-room anesthesia procedures.

Status: early development. The database layer, the ICU, operating-room and non-OR repositories, aggregate counts, the statistics engine, the medical center rename rule, the encrypted backup and restore module and Jalali date conversion are written. The ICU repository passed CI; the rest is not yet verified. The user interface, reports and PWA features are not yet implemented.

## Principles

- All data stays on the device, in IndexedDB. There is no backend, no account and no analytics.
- Patient data is optional and minimal. Backups are encrypted. Exports contain aggregates by default.
- Persian and English, Jalali and Gregorian calendars, light and dark themes.

## Planned stack

React, TypeScript (strict), Vite, Tailwind CSS, shadcn/ui, Dexie.js (IndexedDB), Recharts, React Hook Form with Zod, i18next, Vite PWA plugin with Workbox, Vitest, Playwright, GitHub Actions, GitHub Pages.

## Documentation

- [Architecture and database schema](docs/architecture.md)

## Repository layout

```
src/          application source
public/       static assets (icons, fonts)
tests/        unit, repository, migration, backup and end-to-end tests
docs/         architecture, schema, backup format, user guide
.github/      CI and Pages deployment workflows
```

## Privacy

Do not commit personal data, backups, exports or environment secrets. The `.gitignore` excludes the common patterns (`*.plbackup`, `/exports/`, `.env*`), but review every commit before pushing.

## License

MIT. See [LICENSE](LICENSE).
