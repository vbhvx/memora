# Memora user flow

Memora follows the "Rivet" flow (landing, public pages, sign up, verification, optional two-factor, 4-step onboarding,
dashboard, sections, settings, simulated billing, security, help, lifecycle), adapted to an AI notes and tasks product.
The flow is built on Memora's built-in email and password login. Clerk stays optional and is left as it was: when both
Clerk keys are set, Clerk still handles sign-in at `/sign-in` and `/sign-up`, and the app still accepts either.

## Noun mapping
| Rivet | Memora |
|---|---|
| project | note (and notebook = folder) |
| template / Explore | Templates (`/templates`): "New note from template"; the public Explore page describes the product |
| starter kit, deployments | dropped (no equivalent) |
| workspace (name, region, environment) | workspace name, first notebook, time zone, default view. Region and environment are dropped |
| analytics (API requests, latency) | Analytics: notes created, AI runs by action, tasks completed, 7/14/30/90 days. No request log |
| files | dropped as a separate section; import and export of notes already exist inside notes |
| messages / inbox | Messages: support conversations (`/messages`) |
| add-ons / Products | dropped; AI summaries are a preference, and plans differ by usage limits only |

## Flow
1. **Landing** `/`: static page for signed-out visitors (middleware rewrite); signed-in visitors get the dashboard.
2. **Public pages** (static HTML in `public/landing`): `/explore`, `/pricing` (Free $0, Plus $6, Pro $15; buttons go to `/sign-up?plan=<key>`, which maps to `/register?plan=<key>`), `/about`, `/contact` (mailto form, nothing saved), `/docs` (quick start, configuration, authentication, API reference, deployment, testing). Each ends with Sign up / Log in.
3. **Sign up** `/register`: name (optional), email, password (8+ characters, not a common one). A banner shows the plan chosen on Pricing. The account is created and signed in at once; a verification email is sent and does not block anything. A paid plan chosen at signup starts on that plan with a simulated card.
4. **Log in** `/login`: email and password, Forgot password, Sign up link, Google and GitHub buttons only when configured. A deactivated account shows "Reactivate and log in" (login never reactivates silently). After login the user returns to the page first requested (`?next=`, same-site paths only), else the dashboard, else onboarding if unfinished.
5. **Email verification** `/verify-email?token=`: single-use link (24 h). A banner in the app lets the user resend. A verified email is required to create API keys and to turn on or receive emailed codes.
6. **Two-factor** `/verify-otp`: after a correct password when 2FA is on. Accepts an authenticator code, an emailed 6-digit code, or a recovery code. Turned on later in Security, never at signup. Failed attempts are limited to 5 per 10 minutes.
7. **OAuth**: Google and GitHub, only when `GOOGLE_CLIENT_ID/SECRET` or `GITHUB_CLIENT_ID/SECRET` are set. OAuth users are marked verified. Not exercised in tests (needs real provider credentials).
8. **Password recovery** `/forgot-password`, `/reset-password?token=`: same response whether or not the email exists; 1 h single-use link; setting a new password signs the user out everywhere.
9. **Onboarding** `/onboarding` (forced until finished): 1 Profile (name, organization, role), 2 Preferences (use cases, theme, AI summaries, email choices), 3 Workspace (workspace name, first notebook, time zone, default view), 4 Launch checklist (set up workspace, verify email, write a note, run an AI action, approve AI suggestions as tasks, share a note, create an API key). Each step is saved on the server (progress only moves forward), so a reload resumes in place. "Finish onboarding" goes to the dashboard.
10. **Dashboard** `/`: the existing capture box, recent notes, pinned notes and action items, plus counts (notes, open tasks, AI runs this month, notifications, conversations), quick actions, the Get started checklist, plan usage meters and recent activity.
11. **Sections**: Dashboard, All notes, Pinned, Archived, Search, Tasks and Actions, Templates, Analytics, Notifications, Messages, Trash (existing ones unchanged), plus Profile (details, sign-in methods, activity history).
12. **Account**: Settings (name, workspace, time zone, language, theme, notification choices, preferences), Billing (plan, upgrade/downgrade, cancel or resume at period end, cards, invoices; **simulated**), Security (authenticator app and recovery codes, emailed codes, change password, sessions with revoke, API keys), Help and support (searchable articles, a request form that opens a Messages thread).
13. **Lifecycle**: Logout revokes the session and returns to `/login`. Deactivation (password) signs out everywhere, stops API keys, keeps data. Deletion (password) removes the account and everything it owns permanently, with no grace period.

## Rules
| Rule | Where it is enforced |
|---|---|
| Logged-out user on a protected page goes to login, then back | `src/middleware.ts` (cookie test, `?next=`) and `src/app/(app)/layout.tsx` (real session check) |
| Unfinished onboarding redirects every page to `/onboarding` | `src/app/(app)/layout.tsx`; the onboarding layout sends finished users back to `/` |
| Logged-in user on login/signup/recovery goes to the dashboard | `src/app/(auth)/layout.tsx` |
| Unknown addresses go to dashboard (in) or login (out) | `src/app/[...rest]/page.tsx`; unknown `/api/*` stays a JSON 404 (`src/app/api/[...rest]/route.ts`) |
| API keys and emailed codes need a verified email | `requireVerifiedEmail` (key creation, turning on and sending codes); key requests also re-check at use |
| Destructive actions need password confirmation | deactivate, delete, turn off 2FA, regenerate recovery codes, change password (`confirmIdentity`). Accounts with no password (Clerk, OAuth) type their email instead |

## Data model (additive; `scripts/migrate.mjs` and `src/db/schema/index.ts`)
New columns on `users`: `email_verified_at`, `status`, `deactivated_at`, `password_set`, `onboarding_step`, `plan`, `totp_secret_enc`, `totp_enabled_at`, `email_otp_enabled`. New tables: `auth_tokens`, `recovery_codes`, `user_sessions`, `api_keys`, `oauth_identities`, `subscriptions`, `payment_cards`, `invoices`, `notifications`, `support_threads`, `support_messages`, `activity_events`, `dev_emails`. No column or table is dropped. Profile fields that fit in the existing `preferences` JSON (organization, role, theme, language, time zone, workspace name, notification choices) are stored there.

On first run of the migration, existing users are marked email-verified (once, when the column is added). Existing session cookies carry no session id and stop working outside tests, so everyone logs in once after upgrading. Existing users keep their notes and tasks and start on Free; accounts that already have more than the Free notes limit are not trimmed, they just cannot create more until they upgrade.

## Security notes
- Passwords: bcrypt cost 12. Verification, reset and code tokens, recovery codes and API keys are stored only as peppered SHA-256 hashes; the authenticator secret is AES-256-GCM encrypted. The pepper and key derive from `JWT_SECRET`, so rotating it invalidates tokens and stored authenticator secrets.
- Sessions are server-side rows referenced by a signed cookie (HttpOnly, SameSite=Lax, Secure in production), so they can be listed and revoked. Deactivation, password reset and password change revoke them.
- CSRF: SameSite=Lax plus an Origin check on state-changing `/api` calls (middleware); Bearer calls are exempt.
- Rate limits (login by IP and email, signup, forgot, reset, 2FA, resend, support) are held in process memory. That fits one instance; use a shared store before running several instances or serverless functions.
- Login and forgot-password do not reveal whether an email exists. Signup does say an email is taken (needed for a usable form).
- Mail: no provider is configured, so mail is logged and kept in `dev_emails` outside production; read it at `/dev/mail`. Nothing is sent.
- Billing is simulated: card numbers are checked (Luhn) and discarded; only brand, last four and expiry are stored.
- API keys (`mk_...`) work as `Authorization: Bearer` on the data endpoints (notes, tasks, folders, tags, search, AI). Account, security and billing endpoints refuse them.

## Plans and limits (usage only, not feature gates)
| | Free | Plus ($6) | Pro ($15) |
|---|---|---|---|
| Notes | 100 | 1,000 | unlimited |
| AI runs per month | 30 | 300 | unlimited |
| Active share links | 10 | 50 | unlimited |
| API keys | 1 | 5 | 25 |
Limits are enforced when creating or duplicating notes, running an AI action (before the provider is called), creating share links and creating keys. A refused call returns `PLAN_LIMIT` (HTTP 403). Downgrades are refused while current counts exceed the lower plan.

## What did not change
Notes autosave and version-based conflict detection, revisions, sharing (hashed tokens, view/comment/edit, expiry, revoke), comments, search, and the AI approval workflow (extracted actions are suggestions; nothing becomes a task until reviewed and approved) are untouched. Tests never call a real AI provider (`AI_PROVIDER=mock`).

## Deviations from the reference
- Top-level routes (`/notes`, `/billing`, ...) instead of `/app/`, as before.
- No Explore catalog inside the app beyond Templates; no Products, Projects, starter kits, deployments, request log or separate Files section (see mapping).
- Theme is saved to the account but the app UI is light only for now.
- The onboarding API does not refuse "finish" before step 3 (existing behaviour kept: `onboarded: true` alone completes it); the UI walks the steps in order.
- Onboarding step 4 shows the checklist read-only; it is actionable from the dashboard.
- No authenticator QR image: the setup key and an `otpauth://` link are shown.
- Free allows 10 share links (not fewer) because existing sharing tests and normal use create several.
- Clerk-managed users are auto-provisioned as verified, on Free, without a Memora password. They manage password and 2FA in Clerk; Memora's own Security page still offers sessions (none server-side), API keys and billing to them.

## Running the tests locally
Integration tests need a Postgres database. Use a local scratch database, never a remote one.

```bash
createdb memora_flow_scratch
export U=postgres://localhost:5432/memora_flow_scratch
DATABASE_URL=$U node scripts/migrate.mjs $U
DATABASE_URL=$U TEST_DATABASE_URL=$U npm test          # unit + integration + security
```

Browser tests (Playwright) run against a server you start yourself on the same scratch database, with Clerk keys blanked so the built-in login is used (a `.env.local` with Clerk keys would otherwise switch Clerk on):

```bash
DATABASE_URL=$U TEST_DATABASE_URL=$U AI_PROVIDER=mock APP_URL=http://localhost:3111 \
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY= CLERK_SECRET_KEY= npx next dev -p 3111 &
APP_URL=http://localhost:3111 npm run test:e2e          # set CHROME_PATH to use an installed Chromium
dropdb memora_flow_scratch                              # when done
```
When `APP_URL` is set, Playwright does not start its own server.
