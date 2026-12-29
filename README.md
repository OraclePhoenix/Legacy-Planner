# Legacy Planner

Legacy Planner helps you organize end-of-life tasks, keep the people who matter in one place, and prepare text messages that reach them when the time comes, either because you send them yourself or because you have stopped signing in.

## What it does

- **Checklist**: tasks grouped by category (legal, financial, personal, medical, digital, other) with priority, due dates, notes and progress bars.
- **Contacts**: name, phone and/or email, relationship and priority. Phone numbers are validated and stored in international (E.164) format. CSV import with per-row error reporting, and CSV export.
- **Messages**: write a message per group of recipients, sent by text, email or both. `{{name}}` is replaced with each recipient's name. If a recipient has no number (or no email), the other channel is used. "Text it to me" sends a test to your own phone or email.
- **Sending**: send manually, or let the inactivity check do it (see below).
- **Activity log**: every sign-in, setting change and notification step, with who did it.
- **For my people**: encrypted notes for your emergency contacts (where documents are, accounts, final wishes, instructions). They open only after your messages have actually gone out, and every read shows up in your activity log.
- **Emergency contacts**: people you trust, with their own accounts, who can report that something has happened or confirm a send. They see only your name, whether a run is in progress, and (after your messages have gone out) the notes you left for them.
- **Task reminders**: optional texts to your own phone listing overdue tasks and tasks due soon, at most once per chosen interval.
- **Admin**: review and confirm or reject inactivity runs for users who require it.
- **Installable**: add it to your phone's home screen from the browser's share or menu button. Only the app's own files are kept on the device, never your data.

- **iPhone app**: the same screens as the website in a native iOS app. Both are built from one theme, one set of words and one structure. See [docs/DESIGN.md](docs/DESIGN.md).

## How sending is protected

Nothing goes out from a single click or a single missed login.

**Manual send**
1. Review exactly who receives which message.
2. Type `SEND MY MESSAGES` and re-enter your password.
3. A waiting period starts (default 24 hours, 1 to 168). You get a text warning and can cancel with your password at any time before it ends.

Manual triggers are limited to 5 attempts per hour per account, and failed password attempts are logged.

**Inactivity check** (off by default; needs your own mobile number)
1. After N days without signing in (default 30), you get a check-in text.
2. If you don't sign in within the grace window (default 72 hours), the run either waits for an administrator to confirm (if you turned that on) or is scheduled.
3. A final waiting period (same as manual) runs, with another text to you, before anything is sent.

**Emergency contact report**
1. An emergency contact you added (and who accepted) reports that something has happened, re-entering their own password.
2. You get a text and the same check-in window as inactivity starts. Signing in stops it.
3. After that, the same confirmation and waiting steps as inactivity apply. The reporter can withdraw their report at any time.

You can require an emergency contact to confirm before an inactivity or reported run is scheduled. The person who reported can never be the one who confirms, so add at least two contacts who can confirm if you turn this on.

**Checking in without signing in.** Check-in, report and final-notice texts include a one-time link (it asks for a tap, so phone link previews can't use it), and replying **OK** to the text works too. Replies are matched to your account by your saved number. Note that anyone holding your phone can check in for you this way, which only ever delays a send; an emergency contact can report again.

Signing in, checking in, or any activity while signed in, at any point before sending cancels an inactivity or reported run automatically. Nobody can confirm a run on their own account.

**Server-side guards**
- Only one open run per account, enforced by the database.
- Each message to each contact on each channel is claimed in the database before it is sent, so a retry or a second server can never send it twice.
- A text or email that fails is tried again after 5 and 30 minutes before it counts as failed. A run stays "dispatching" until every message has an outcome. If the server stops mid-send, that message is marked "outcome unknown" rather than resent.
- With `PUBLIC_API_URL` set, Twilio delivery receipts show whether each text reached the phone. "Who got what" on the Send page lists every message's status.
- `NOTIFICATIONS_ENABLED=false` is a master switch: scheduled runs wait and nothing is sent.
- Without Twilio credentials the app runs in mock mode and only logs messages.

## Security

- Passwords hashed with bcrypt; JWT sessions. Changing your password signs out every other device.
- **Forgot password**: a 6-digit code goes to your saved mobile number (and your email, if SMTP is set up). It works once, for 15 minutes, with five guesses; at most three are sent an hour. The response never reveals whether an account exists. For accounts with no number, whoever runs the server can run `npm run reset-password -- someone@example.com` to get a temporary password.
- **Two-step sign-in** (optional, in Settings): a code from an authenticator app plus ten single-use recovery codes. Codes can't be reused and five wrong codes lock sign-in for 15 minutes. If someone loses both, the operator can add `--turn-off-two-step` to the reset command.
- Twilio webhooks (delivery receipts and replies) are refused unless they carry a valid Twilio signature.
- Contact names, phone numbers, emails, your own phone number, message bodies and subjects, notes for your people and authenticator secrets are encrypted at rest with AES-256-GCM. Your phone number also has a keyed hash so incoming replies can be matched without decrypting every number.
- Helmet security headers, CORS locked to `FRONTEND_URL`, rate limits on sign-in and on the API, input validation on every route.

## Quick start (Docker)

```bash
cp .env.example .env
# Fill in JWT_SECRET, ENCRYPTION_KEY and POSTGRES_PASSWORD (generation commands are in the file).
# Leave the Twilio values blank to start in mock mode.
docker compose up --build
```

Open http://localhost:3000 and create an account.

To make someone an administrator:

```bash
docker compose exec backend npm run make-admin -- someone@example.com
```

## Local development

Requirements: Node 20+ and PostgreSQL 14+. Building the iOS app needs Node 24+.

```bash
# Backend
cd backend
npm install
export $(grep -v '^#' ../.env | xargs)   # or set DATABASE_URL, JWT_SECRET, ENCRYPTION_KEY yourself
npm run dev                               # http://localhost:4000, runs migrations on start

# Frontend (second terminal)
cd frontend
npm install
npm run dev                               # http://localhost:3000, proxies /api to :4000
```

### Tests

The backend tests run against a real PostgreSQL database named `legacy_test`:

```bash
createdb legacy_test
cd backend
TEST_DATABASE_URL=postgres://USER:PASS@localhost:5432/legacy_test npm test
```

They cover auth, ownership checks, encryption at rest, CSV import/export, and the full manual and inactivity send flows with simulated time.

The frontend has its own checks:

```bash
cd frontend
npm test          # one theme, one set of words, one structure (about a second)
createdb legacy_e2e
E2E_DATABASE_URL=postgres://USER:PASS@localhost:5432/legacy_e2e npm run e2e   # real browser, desktop and iPhone size
```

CI also builds the iOS app and runs it in an iPhone simulator.

To fill a development server with an invented plan to look at, run `node tools/demo-data.mjs`. It prints the sign-in details.

## Configuration

All settings are environment variables; see `.env.example` for the full list with comments.

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Signs sign-in tokens. At least 32 characters in production. |
| `ENCRYPTION_KEY` | 64 hex characters. Encrypts contacts and messages. Back it up. |
| `DATABASE_URL` | PostgreSQL connection string. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | Twilio credentials. Blank means mock mode. |
| `PUBLIC_API_URL` | Public https address of the API. Turns on Twilio delivery receipts and text replies. |
| `SMTP_URL`, `EMAIL_FROM` | Email sending, e.g. `smtps://user:pass@smtp.example.com:465`. Blank means mock mode. |
| `NOTIFICATIONS_ENABLED` | Master switch for sending. |
| `SCHEDULER_INTERVAL_MS` | How often inactivity and due sends are checked. |
| `AUTH_RATE_LIMIT`, `API_RATE_LIMIT` | Sign-in attempts (default 20) and all requests (default 300) allowed per address per 15 minutes. |
| `DEFAULT_PHONE_COUNTRY` | Region for numbers entered without a country code. |

## Going live with Twilio

1. Put your Twilio account SID, auth token and number in `.env`, then check it end to end. This sends one real text and waits for the delivery receipt:
   ```bash
   docker compose exec backend npm run sms-test -- +15551234567
   ```
2. Set `PUBLIC_API_URL` to the https address where the app is reachable (for example `https://planner.example.com`) and restart.
3. In the Twilio console, under your number's messaging settings, set "A message comes in" to `POST https://planner.example.com/api/webhooks/twilio/inbound`. Delivery receipts need no console setup.
4. Sign in, add your own number in Settings and press **Send me a test text**. Reply OK to a check-in text to confirm replies work.

US numbers usually need A2P 10DLC registration in Twilio before carriers deliver texts reliably.

## Project layout

```
backend/
  migrations/        SQL schema
  src/
    routes/          REST endpoints
    services/        activations (send lifecycle), scheduler, sms, audit
    middleware/      auth, validation, errors
    utils/           encryption, phone validation, clock
  tests/             Jest + Supertest against PostgreSQL
frontend/
  design/            Theme, words and structure shared by the web and iOS apps
  src/               Screens and components for both apps
  ios/               Xcode project for the iOS app
  tests/, e2e/       Consistency checks and browser tests
docs/DESIGN.md       How to change the design, and how to build the iOS app
tools/               Invented demo data
docker-compose.yml   PostgreSQL + API + Nginx-served frontend
```

## API overview

All routes are under `/api` and need `Authorization: Bearer <token>` except sign-in.

| Method | Path | |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login` | Create account, sign in (`code` too when two-step sign-in is on) |
| POST | `/auth/forgot-password`, `/auth/reset-password` | Text a reset code, then set a new password with it |
| POST | `/auth/check-in` | Check in with the one-time link token from a text |
| POST | `/me/test-message` | Send a test, or one of your messages, to yourself |
| POST | `/me/two-factor/setup`, `/enable`, `/disable`, `/recovery-codes` | Two-step sign-in |
| GET, POST, PATCH, DELETE | `/vault`, `/vault/:id` | Notes for your people; `GET /trustees/people/:ownerId/vault` for emergency contacts after a send |
| GET | `/activations/:id/deliveries` | Status of every message in a run |
| POST | `/webhooks/twilio/status`, `/webhooks/twilio/inbound` | Twilio delivery receipts and replies (signed) |
| GET, PATCH | `/me` | Profile and inactivity settings |
| POST | `/me/check-in`, `/me/password` | Check in, change password |
| GET, POST, PATCH, DELETE | `/checklist`, `/checklist/:id` | Tasks; `GET /checklist/summary` for progress |
| GET, POST, PATCH, DELETE | `/contacts`, `/contacts/:id` | Contacts; `POST /contacts/import`, `GET /contacts/export` |
| GET, POST, PATCH, DELETE | `/templates`, `/templates/:id` | Messages and their recipients |
| GET, POST | `/activations` | List runs; trigger with `{ password, confirmationPhrase }` |
| POST | `/activations/:id/cancel` | Cancel with `{ password }` |
| GET, POST, PATCH, DELETE | `/trustees`, `/trustees/:id` | Your emergency contacts |
| GET, POST | `/trustees/invitations`, `/trustees/invitations/:id/accept` or `/decline` | Invitations to be someone's emergency contact |
| GET | `/trustees/people` | People who trust you, and any run in progress |
| POST | `/trustees/people/:ownerId/report`, `.../activations/:id/confirm`, `.../activations/:id/withdraw` | Report, confirm or withdraw, each with `{ password }` |
| GET | `/audit` | Activity log (`page`, `limit`) |
| GET, POST | `/admin/activations`, `/admin/activations/:id/confirm`, `/:id/reject` | Admin only |
