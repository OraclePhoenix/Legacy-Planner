# Legacy Planner

`backend/` is an Express and PostgreSQL API. `frontend/` is one React app that ships as the website and, through Capacitor, as the iOS app in `frontend/ios`. Read `docs/DESIGN.md` before changing anything people see.

- Colors, sizes and type: `frontend/design/theme.json`. Wording: `design/words.json`. Navigation: `design/structure.json`. Never put a raw color, a font size or a phrase in a screen.
- Don't edit generated files (listed by `outputs()` in `design/build.mjs`). Run `npm run design`.
- Build screens from `src/components/ui.jsx` and `feedback.jsx`. Extend those before writing one-off markup or CSS.
- Anything that differs between the website and iOS goes in `src/platform.js`.
- A new `audit.record` action needs a phrase in `words.json` under `activity.events`.

Checks, from `frontend/`: `npm test` (fast, run after every change), `npm run e2e` (needs PostgreSQL with a `legacy_e2e` database owned by `legacy`/`legacy`, or `E2E_DATABASE_URL`). From `backend/`: `npm test` (needs `legacy_test`). Tests must never send real messages: leave Twilio and SMTP settings empty.
