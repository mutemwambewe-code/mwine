# GEMINI.md

This file provides guidance to Gemini / Antigravity when working with code in this repository. Keep `CLAUDE.md` intact for teammates using Claude; also consult `PRODUCT.md` and `DESIGN.md` for product and UI standards.

## What this is

Property management product for Zambian landlords (documented as Assetta at `assetta.site` in `CLAUDE.md`, and referenced as Mwine in recent development notes—confirm with the owner before changing live brand names, domains, or project IDs). Keep copy and design premium, and never position it as cheap software. Next.js 15 App Router app on Vercel using Firebase Auth and Firestore (project `studio-1238223014-799ca`), Lenco for mobile money payments, Africa's Talking for SMS, and Resend for email. `README.md` is Firebase Studio starter text and `docs/blueprint.md` uses an old name (PropEase Zambia); neither describes the current app.

## Commands

`bun.lock` is the only lockfile—always use Bun for dependency changes (`npm` creates a competing lockfile). On Windows, if `bun` is not on `PATH`, invoke `%USERPROFILE%\.bun\bin\bun.exe`.

```sh
bun install
bun run dev        # next dev on port 3000
bun run build
bun run lint
node node_modules/typescript/bin/tsc --noEmit --types node   # not npx tsc (runs an unrelated package in Git Bash)
bun run test       # unit tests in tests/unit (Bun's built-in runner)
bun run test:rules # firestore.rules against the emulator; needs Java and Firebase CLI
bun run test:emulator # server code needing Firestore (tests/emulator), against the emulator
firebase deploy --only firestore:rules
```

- Unit tests use `bun:test`, so `tests/` is excluded from `tsconfig.json`. Keep them on pure logic in `src/lib`.
- `tests/firestore-rules.mjs` runs only inside the emulator on project `demo-assetta`. Add a check there for every rules change.
- `tests/emulator` holds Bun tests for server code reading/writing Firestore (transactions, caps, cross-account checks); pass the emulator `db`.
- `next.config.js` ignores TypeScript and ESLint errors during builds—a passing build proves neither. Run them separately.
- Use `--types node` for typechecking. Plain `bun run typecheck` stops early at an unrelated `minimatch` types error (TS2688).
- Errors under `.next/types/` come from generated files (including empty `%5BpropertyId%5D` and `%5BtenantId%5D` pages). Focus on errors under `src/`.
- Firestore rules and indexes do not deploy with Vercel; deploy them explicitly via Firebase CLI.

## Architecture

**Client side.** App pages are client components. `ClientProviders` loads `AppProviderTree` (separate chunk) for every route including `/login` and `/signup` (Firebase, subscription, property, tenant, template, message log, utility providers, `AppLayout`, early Lenco script). `AppLayout` routes signed-out visitors to `/login` and gated users to `/billing`. `/` is the public landing page and redirects signed-in users to `/dashboard`.

**Public pages.** `/q/{token}`, `/track/{token}`, `/privacy`, and `/terms` live in `(public)` and `isPublicPath` (`src/lib/public-paths.ts`). `ClientProviders` renders them alone—no redirect, no browser Firebase/Lenco, identical for signed-in managers—server-rendered with `PublicShell`. New public pages need both the route group and `isPublicPath`. Token pages get `strict-origin` (`/q`) or `no-referrer` (`/track`), `noindex`, and `frame-ancestors 'none'` via `next.config.js`, and are `force-dynamic` so revocation takes effect immediately. `resolveQrCode` and `resolveTrackingToken` (`src/lib/qr/resolve.ts`) return `null` for every inactive case (rendering one neutral page); only their `view` objects (`src/lib/qr/public-view.ts`) may reach the page.

**Data.** Nearly everything lives under `users/{uid}/...` (`properties`, `tenants`, `invoices`, `messagelogs`, `templates`, `utilitybills`, `leases`, `maintenance_tickets`, `vendors`, `tax_returns`, `payments`, `subscriptions`). Providers in `src/components/*/*-provider.tsx` read/write directly with the Firebase client SDK, making `firestore.rules` the real access control. Top-level `payments` is server-only (no rule = client denied).

**Server boundary.** Route handlers (`src/app/api`) and server actions (`src/app/actions`) use the Admin SDK (`src/lib/firebase-admin.ts`), bypassing rules. Every export from a `'use server'` file is a public endpoint and must verify its caller:
- Server actions accept `idToken` (from `user.getIdToken()`) and check it via `verifyIdToken` or `getSubscribedUid` (`src/lib/server-auth.ts`).
- Route handlers use `getUidFromRequest`; clients send `authHeaders(user)` (`src/lib/auth-headers.ts`).
- Always take `uid` from the verified token—never from the request body or query.
- Keep non-public helpers (e.g., `src/lib/sms.ts`) outside `'use server'` files.

**Subscriptions.** `hasActiveAccess` (`src/lib/subscription-access.ts`) is the single access rule for both `useSubscription` and server. Includes a 3-day grace period after `current_period_end`. `ACTIVE` with no end date = manually granted (does not expire); `TRIAL` with no end date = ended. Only the server may write role and subscription fields (enforced by rules).

**Payments.** Client calls `/api/payments/initiate`, creating `payments/{reference}` with a server-generated reference. Lenco collects payment. Both `/api/payments/verify` (polled) and `/api/lenco/webhook` call `activateSubscriptionForPayment` (`src/lib/subscription-activation.ts`), a transaction that activates once and rejects underpayment. Never trust client-sent amounts. Closing Lenco or clicking "Cancel this payment" calls `/api/payments/cancel`, marking unfinished payments `cancelled`; `/api/payments/verify` preserves `cancelled` while Lenco reports pending, but a payment that succeeds still activates. Pass no phone to Lenco's widget and store no payer phone on payment records.

**Pricing.** `src/lib/pricing.ts` is the sole price source. `/api/payments/initiate` quotes from `max(chosen units, actual unit count)` so landlords can pre-pay for more units but never under-pay; `activateSubscriptionForPayment` verifies paid amount against that quote. SMS/email allowances are enforced by `reserveUsage` (`src/lib/usage.ts`), which also blocks sending if an account holds more units than paid for. Server-only collections (no rules): `billing_profiles`, `usage`, `trial_grants`, `zra_connections`, `zra_device_claims`, `smart_invoices`, `automation_settings`, `automation_sends`, `sms_messages`, `sms_contacts`, `email_documents`, `rate_limits`, `qr_dedupe`, `qr_tracking`, `qr_slots`, `request_alerts`, `landlord_contacts`.

**Unit allowance.** Paid accounts may hold up to their `billing_profiles` plan limit (`unitLimitFor` in `src/lib/unit-allowance.ts`, returned as `unitLimit` by `/api/billing/summary`); trials and admins have no limit. `UnitAllowanceProvider` (`src/components/billing/unit-allowance.tsx`) checks via `ensureRoomFor` before adding properties/units and offers `/billing?units=N`. Since rules cannot sum units across properties, `reserveUsage` is the server backstop.

**Rent maths.** `calculateRentDetails` (`src/lib/rent.ts`) is the single rule for due dates and balances (used by tenant provider and server). Rent is due monthly on lease start day with a 7-day grace period before overdue. Stored `rentStatus`, `nextDueDate`, and `balance` on tenant docs go stale—always recalculate. `rentStatus` (`Paid` / `Pending` / `Overdue`) comes from balance alone; ended leases show beside it (`leaseEnded`, `leaseEndLabel` in `src/lib/lease.ts`), never replacing it, so arrears stay visible. Rent accrues past lease end while the tenant stays until a move-out date is recorded in the tenant page's Lease ended panel (`leaseEndPlan`: `renewing`, `leaving`, or `eviction`). Auto rent reminders stop when a lease ends. Never label a tenant evicted (requires notice and court order). Totals owed use `totalOwed` (all unpaid months), not one month's rent.

**Automations.** Vercel Cron invokes `/api/cron/automations` twice each morning (`vercel.json`) with `Authorization: Bearer $CRON_SECRET`. `runDailyAutomations` (`src/lib/automation/runner.ts`) plans messages via pure `planTenantMessages` (`planner.ts`, also powering "Coming up"), claims each in `automation_sends` via doc create (at-most-once), and sends via `deliverToTenant` (`deliver.ts`, reserves usage + logs `messagelogs`). Per-landlord settings live in `automation_settings` (cleaned by `sanitizeAutomationSettings` on save/read); all off until enabled at `/automations`. Receipts use `sendPaymentReceipt` when a payment is logged. Each SMS logs provider ID in `sms_messages` (for `/api/messaging/webhook` delivery reports) and latest sender in `sms_contacts` (for inbound reply routing via `findSmsSender` in `src/lib/sms-routing.ts`—never scan all tenants). The run stops starting new sends at its deadline (a `sending` claim is never retried) and caps concurrency (`ACCOUNT_CONCURRENCY`, `MESSAGE_CONCURRENCY`).

**Load.** `ClientProviders` wraps every page, so listeners must stay bounded: message logs cap at `RECENT_LOG_LIMIT`, loading older entries one at a time. Prefer `orderBy` + `limit` over full-collection listeners for growing data. `reserveUsage` caches unit count for 1 minute instead of reading all properties per send. Queries must use equality filters only or have an index in `firestore.indexes.json` (`firebase deploy --only firestore:indexes`), which also defines `expireAt` TTL policies.

**Trial.** New accounts start `INACTIVE` until `/verify-email` calls `/api/subscription/trial` (requires verified email; one trial per account).

**Tax.** `src/lib/zra/rental-tax.ts` holds rental tax rates—first file to update after a Budget. ZRA has no public filing API; landlords file on TaxOnline and log references in `users/{uid}/tax_returns`. Smart Invoice stays off until `ZRA_VSDC_BASE_URL` is set (`docs/zra-smart-invoice.md`).

**Owner access.** `role: 'ADMIN'` gives free, unlimited access. `node scripts/grant-owner.mjs` lists admins; passing a verified email makes that account the sole admin.

**Webhooks.**
- `/api/lenco/webhook`: verifies `X-Lenco-Signature` over raw body (`req.text()` before parsing).
- `/api/messaging/webhook`: Africa's Talking (unsigned) requires `?token=` matching `AFRICASTALKING_WEBHOOK_TOKEN`.

**Landlord contact.** Every tenant email (invoices, automations, receipts) ends with `landlordContactHtml`, and invoice/message PDFs print the same lines. `getLandlordIdentity` resolves from `landlord_contacts/{uid}` (set at Settings > Payments via `saveLandlordContact`, which emails the owner on every change and allows 20/day), falling back to profile name/phone and verified login email.

**Email.** Send all emails via `sendEmail` / `sendEmailBatch` (`src/lib/resend.ts`) and build HTML with `renderEmail` (`src/lib/email/layout.ts`, adds `public/email/assetta-wordmark.png`). Escape all user-supplied text with `escapeHtml` (`src/lib/html.ts`) or `emailParagraphs`.

**Documents.** Tenant emails (`send-invoice-email.ts`, `deliver.ts`) store a copy in server-only `email_documents` under a random 128-bit token and link to `/documents/{token}`, which renders PDF via `src/lib/pdf/documents.ts` (jsPDF). Invoice emails always use the invoice stored in `users/{uid}/invoices`, never browser-sent data.

**Rent payment details.** Set at `/settings?tab=payments`, stored as `rent_payment_details` on profile, shown on every invoice, and always cleaned via `sanitizeRentPaymentDetails` (`src/lib/rent-payment-details.ts`). Temporary until in-app rent payments ship.

**Units.** Properties list named units in `unitList` (`[{ id, label }]`) with `units == unitList.length` (enforced by rules, since billing counts `units`). Tenants reference `unitId` and keep `unit` label for display. Use helpers in `src/lib/units.ts` (`propertyUnits`, `occupancyByUnit`, `occupiedUnitCount`, `tenantInProperty`, `unitForTenant`) instead of comparing names. QR codes, maintenance reports, and applications reference `unitId`. Legacy properties lack `unitList` until the landlord runs "Set up units".

**Plan features.** `planIncludes(access, feature)` (`src/lib/pricing.ts`) gates plan capabilities. Build `access` via `planAccess(profile, tier)` (`src/lib/subscription-access.ts`); tier lives in server-only `billing_profiles` and reaches the browser via `/api/billing/summary`. QR codes are included with Portfolio, active trials (`TRIAL_FEATURES`), and admins.

**QR codes.** Each property has up to two codes (Apply, Report) at top-level `qr_codes/{token}` (128 random bits; only token in `/q/{token}`—never put UID or property ID in public URLs/pages). Server-write only; owners read their own. `QrCodesSection` calls `src/app/actions/qr-codes.ts` -> `src/lib/qr/codes.ts`: one live code per property+type via transaction on `qr_slots`, max 10 new codes/type/day. Creating/replacing needs QR access; disabling never does. Deleting a property disables its codes. `qrCodeUrl` (`src/lib/qr/links.ts`) uses `NEXT_PUBLIC_APP_URL` only if public `https://`, else `https://assetta.site`. `src/lib/qr/render.ts` renders via `uqr` (level Q, 4-module quiet zone) for preview/PNG/SVG; `src/lib/qr/poster.ts` builds A4 PDF posters. `ScanBeacon` posts to `/api/qr/scan` (max 60 scans/code/hour, no visitor data). Disabled codes get `expireAt` (400-day TTL).
- **Apply:** `ApplyForm` -> `/api/qr/apply` -> `parseApplication` (`src/lib/qr/forms.ts`, zod) -> re-resolve token -> Turnstile (`src/lib/qr/protect.ts`, fails closed without keys) -> `submitApplication` (`src/lib/qr/applications.ts`). One transaction handles retry key (`qr_dedupe`), same-phone repeat within a day (`repeats` on first application), and salted-hash `rate_limits` (`src/lib/qr/rate-limits.ts`: 5/hr & 20/day per address across public forms, 60/day per code). Filled honeypot (`hp`) returns fake success.
- **Report:** `ReportForm` -> `/api/qr/report` -> `parseReport` + `submitReport` (`src/lib/qr/reports.ts`). Reporter picks a unit by ID or `UNIT_ELSEWHERE` (`reportUnit` reads label from property, never form). Phone matched only against that property's tenants (`tenantsAtProperty` in `resolve.ts`), setting `verified` + `tenantId` with identical response either way. Repeat report from same phone within a day creates a new ticket marked `repeatOf` (never leaks first ticket's tracking link). Each report gets a reference + `/track/{token}` (`qr_tracking`, 400-day TTL). Property `emergencyContact` appears on Report page only if set and passes `phoneKey`. No photo uploads (Firebase Storage not configured).
- **Forms & retention:** Tab-scoped drafts (`useDraft` in `src/components/public/form-parts.tsx`, `sessionStorage` with retry key; never checkboxes or honeypot); focus first invalid field on refusal, focus success heading on submit. Applications go to `users/{uid}/tenant_applications` (18-month `APPLICATION_RETENTION_DAYS` TTL) and reports to `users/{uid}/maintenance_tickets` with `source: 'qr'`—server-created only, reporter/applicant payload immutable in rules. Public forms must name the landlord as data controller + contact (DPA s64), get consent mentioning storage outside Zambia (ss15, 71), and confirm sender is 18+ (s17). Shared labels/categories/statuses/limits live in `src/lib/qr/shared.ts` (status lists must match rules; checked by unit test). `src/lib/qr/access.ts`: both types work with QR access; Report codes stay live 30 days after Portfolio lapses; Pro and ended trials show the neutral page.

**Requests inbox.** `/requests` lists reports (`maintenance_tickets`) and applications (`tenant_applications`) with property/status filters; nav badge (`useRequestCounts`, refreshes every 5 min) counts unhandled items. Uses actions in `src/app/actions/requests.ts` -> `src/lib/requests/inbox.ts` + zod patches in `src/lib/requests/shared.ts`. Managers may only edit `status`, `urgency`, `cost`, `vendor` (same account), and `notes` on tickets, and `status`/`notes` on applications. Applications become approved only via `markApplicationApproved` after `AddTenant` (`prefill` + `onAdded`) enforces unit/capacity checks. Deleting a ticket also deletes its `qr_tracking` link. `verified` only means phone matched a tenant (UI states this).

**Request alerts.** On new report/application, route invokes `alertNewRequest` (`src/lib/requests/alerts.ts`) inside `after()`. Alerts go only to the code owner's verified Firebase Auth email and `request_alerts/{uid}.phone` (Settings > Preferences) or profile phone—never to public form input. `planAlert` (`alert-plan.ts`) decides in a transaction on `request_alerts/{uid}`: emergencies send immediately; others send immediately unless one went in the last `ALERT_QUIET_MINUTES` (else held for next alert or morning summary via `sendHeldAlerts` in automations cron). Daily Lusaka caps: `ALERT_SMS_PER_DAY`, `ALERT_EMAILS_PER_DAY` (emergencies included), `ALERT_TESTS_PER_DAY`. Alerts do not call `reserveUsage`. SMS alerts omit names/numbers/descriptions; email alerts escape all form input.

**Legal.** `/terms` and `/privacy` mirror the legal pack drafted for Zambian lawyer review—update pack and pages together, never claim compliance. Company details live in `src/lib/legal/company.ts` (blanks omitted). Bumping `LEGAL_VERSION` forces re-acceptance via `LegalConsentPrompt`. `acceptLegalTerms` writes server-only `legal_consent` and `legal_consent_history` (DPA s15(4)); sign-up calls it right after profile creation. Settings > Your data offers JSON export (ss58, 65) and deletion request (`requestAccountDeletion`, s60), emailing owner to run `bun scripts/erase-account.ts <uid>` within 30 days (dry run; add `--erase --email=<email>`). Uses `eraseAccount` (`src/lib/erase-account.ts`), retaining anonymised subscription payments for tax law—add every new user-keyed collection to `ERASED_COLLECTIONS` and its emulator test. Tenant emails end with `tenantRightsFooterHtml`; first SMS carries `withFirstSmsNotice` (`privacyNoticeSentAt` on tenant, s61(5)). Never set a TTL shorter than 400 days on personal data (s51(1)). Never add sensitive personal data fields (s2: race, marital status, sex, religion, health, etc.—cannot leave Zambia under s70(3)). Database is in `us-central1` (cross-border storage relies on consent + Commissioner authorisation, ss70–71).

**Offline and install.** `public/sw.js` is hand-written (`next-pwa` stays disabled): network-first app pages with offline fallback, cache-first `/_next/static`, never caching `/api`, `/q`, `/track`, `/documents`, RSC requests, or cross-origin. `OfflineSupport` registers it in prod + shows offline banner. Browser Firestore uses `persistentLocalCache` (`firestoreFor` in `src/firebase/index.ts`); every sign-out must call `signOutAndClear` (`src/firebase/sign-out.ts`). `InstallPrompt` shows after 30s, rests 14 days on "Not now", max 3 times; iOS gets Share > Add to Home Screen steps; Settings > Preferences has `InstallAppCard`.

**Help and feedback.** `GettingStarted` ticks off from live data; `Tour` (`src/components/tutorial/tour.tsx`) spotlights `data-tour` items; Settings > "Replay the tutorial" resets both. `FeedbackPrompt` uses `src/lib/feedback-schedule.ts` (14d + 5 sessions first; 90d after answer, 30d after "Not now", 180d after two dismissals, max 3/yr); `FeedbackCard` is always in Settings. Both email `mutemwa@assetta.site` via `sendFeedbackEmail` (max 5/day/account). `BrandedLoader` rotates tips.

**WhatsApp.** Click-to-chat only (`whatsappLink` in `src/lib/whatsapp.ts`): `WhatsAppSender` opens the landlord's WhatsApp prefilled and logs `method: 'WhatsApp'`. Automated WhatsApp requires WhatsApp Business Platform.

## Data model quirks

- Tenants link to properties by `propertyId`, falling back to `Tenant.property` name for older records; always use `tenantInProperty`. Renaming a property updates tenant names.
- Older properties have only `units` count (no `unitList`); their tenants have free-text `unit` (no `unitId`).
- `rent_payment_details` on profile is written only by `saveRentPaymentDetails` (emails owner on change, 20 changes/Lusaka day stored in same field); rules block client writes.
- Tenant photos are small data-URL thumbnails on the tenant doc—keep them small since every page loads all tenants.
- Tickets and applications are read/mutated only via Requests inbox server actions (`/requests`), never client listeners.
- Any Firestore listener refused by deployed rules crashes the app to the global error page (`FirebaseErrorListener` rethrows). Deploy rules before shipping new client queries, or read via server action.
- `src/dataconnect-generated` and `dataconnect/` are unused starter output.

## Environment variables

Set on Vercel and `.env.local`: `FIREBASE_SERVICE_ACCOUNT_KEY`, `LENCO_SECRET_KEY`, `LENCO_WEBHOOK_SIGNATURE_KEY`, `LENCO_IS_SANDBOX`, `NEXT_PUBLIC_LENCO_PUBLIC_KEY`, `NEXT_PUBLIC_LENCO_IS_SANDBOX`, `AFRICASTALKING_API_KEY`, `AFRICASTALKING_USERNAME`, `AFRICASTALKING_SENDER_ID`, `AFRICASTALKING_WEBHOOK_TOKEN`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `NEXT_PUBLIC_APP_URL`, `CRON_SECRET` (required for automations), `TURNSTILE_SECRET_KEY` (required for public QR forms). Built-in site key: `ASSETTA_TURNSTILE_SITE_KEY` (`src/lib/qr/protect.ts`); server checks action + `turnstileHostnames`. Optional: `TURNSTILE_SITE_KEY` (overrides built-in; previews use Cloudflare test keys), `TURNSTILE_HOSTNAMES` (comma-separated override), `ZRA_VSDC_BASE_URL`, `ZRA_VSDC_PROXY_TOKEN`, `PUBLIC_FORM_HASH_SECRET` (else derived from service account key), and dev-only `TURNSTILE_DISABLED=true`.

## Security

Review security at every stage, even on non-security requests. Fix vulnerabilities found in code and report what changed. Always get owner approval before deploying or changing production settings.
