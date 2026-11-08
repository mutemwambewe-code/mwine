# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Assetta is a high-ticket, flagship property management product for Zambian landlords, live at assetta.site. Keep copy and design premium, and never position it as cheap software. It is a Next.js 15 App Router app on Vercel, using Firebase Auth and Firestore (project `studio-1238223014-799ca`), Lenco for mobile money payments, Africa's Talking for SMS, and Resend for email. The README is the Firebase Studio starter text, and `docs/blueprint.md` uses an old name (PropEase Zambia), so neither describes the current app.

## Commands

`bun.lock` is the only lockfile, so use Bun for dependency changes. npm would create a competing lockfile.

```sh
bun install
bun run dev        # next dev on port 3000
bun run build
bun run lint
npx tsc --noEmit --types node
bun run test       # unit tests in tests/unit (Bun's built-in runner)
bun run test:rules # firestore.rules against the emulator; needs Java and the Firebase CLI
bun run test:emulator # server code that needs Firestore (tests/emulator), against the emulator
firebase deploy --only firestore:rules
```

- Unit tests use `bun:test`, so `tests/` is excluded from `tsconfig.json`. Keep them on pure logic in `src/lib`.
- `tests/firestore-rules.mjs` runs only inside the emulator, on the `demo-assetta` project. Add a check there for every rules change.
- `tests/emulator` holds Bun tests for server code that reads or writes Firestore (transactions, caps, cross-account checks). They take `db` as an argument, so pass the emulator database.
- `next.config.js` ignores TypeScript and ESLint errors during builds, so a passing build proves neither. Run them separately.
- Use `--types node` for typechecking. Plain `bun run typecheck` stops at an unrelated `minimatch` types error (TS2688) before it checks any code, so it reports almost nothing.
- Errors under `.next/types/` come from generated files, including the empty `%5BpropertyId%5D` and `%5BtenantId%5D` page files. Look for errors under `src/`.
- Firestore rules do not deploy with the app. They are live only after the deploy command above.

## Architecture

**Client side.** App pages are client components. `ClientProviders` loads `AppProviderTree` (a separate chunk) for every route, including `/login` and `/signup`: the Firebase, subscription, property, tenant, template, message log and utility providers, then `AppLayout`, plus an early load of the Lenco script. `AppLayout` sends signed-out visitors to `/login` and gated users to `/billing`. `/` is the public landing page, which sends signed-in users to `/dashboard`.

**Public pages.** `/q/{token}`, `/track/{token}`, `/privacy` and `/terms` live in the `(public)` route group and are listed in `isPublicPath` (`src/lib/public-paths.ts`). For those paths `ClientProviders` renders the page alone, so they never redirect, never load Firebase or Lenco in the browser, and look the same to a signed-in manager. They are server-rendered with `PublicShell`. A new public page needs both the route group and `isPublicPath`. Token pages get a referrer policy that never sends the path (`strict-origin` on `/q`, `no-referrer` on `/track`), `noindex` and `frame-ancestors 'none'` headers from `next.config.js`, and are `force-dynamic` so revoking a code works on the next request. `resolveQrCode` and `resolveTrackingToken` (`src/lib/qr/resolve.ts`) return null for every inactive case, which renders one neutral page, and only their `view` objects (`src/lib/qr/public-view.ts`) may reach the page.

**Data.** Almost everything is under `users/{uid}/...` (properties, tenants, invoices, messagelogs, templates, utilitybills, leases, maintenance_tickets, vendors, tax_returns, payments, subscriptions). Providers in `src/components/*/*-provider.tsx` read and write these directly with the Firebase client SDK, so `firestore.rules` is the real access control. The top-level `payments` collection is server-only and has no rule, so clients are denied.

**Server boundary.** Route handlers in `src/app/api` and actions in `src/app/actions` use the Admin SDK (`src/lib/firebase-admin.ts`), which bypasses the rules. Every function exported from a `'use server'` file is a public endpoint, so each one must verify its caller:
- Server actions take an `idToken` argument, sent by the client from `user.getIdToken()`, and check it with `verifyIdToken` or `getSubscribedUid` in `src/lib/server-auth.ts`.
- Route handlers use `getUidFromRequest`, and the client sends `authHeaders(user)` from `src/lib/auth-headers.ts`.
- Take the user ID from the verified token, never from the request body or query.
- Keep helpers that must not be public, such as `src/lib/sms.ts`, outside `'use server'` files.

**Subscriptions.** `hasActiveAccess` in `src/lib/subscription-access.ts` is the one access rule, used by both `useSubscription` and the server. It includes a 3 day grace period after `current_period_end`. An `ACTIVE` user with no end date counts as granted by hand and does not expire, but a `TRIAL` with no end date counts as ended. Only the server may write role and subscription fields, which the rules enforce.

**Payments.** The client calls `/api/payments/initiate`, which creates a `payments/{reference}` record with a server-generated reference. The Lenco widget collects the payment. Then `/api/payments/verify` (polled by the client) and `/api/lenco/webhook` (called by Lenco) both go through `activateSubscriptionForPayment` in `src/lib/subscription-activation.ts`, a transaction that activates each payment once and rejects underpayment. Client-sent amounts are never trusted.

**Pricing.** `src/lib/pricing.ts` is the only source of prices. `/api/payments/initiate` quotes from the real unit count in the account, and `activateSubscriptionForPayment` checks the paid amount against that quote. SMS and email allowances are enforced by `reserveUsage` in `src/lib/usage.ts`, which also blocks sending when an account has more units than it paid for. The `billing_profiles`, `usage`, `trial_grants`, `zra_connections`, `zra_device_claims`, `smart_invoices`, `automation_settings`, `automation_sends`, `sms_messages`, `sms_contacts`, `email_documents`, `rate_limits`, `qr_dedupe`, `qr_tracking` and `qr_slots` collections have no rules, so only the server can reach them.

**Rent maths.** `calculateRentDetails` in `src/lib/rent.ts` is the one rule for due dates and balances, used by the tenant provider and the server. Rent falls due monthly on the lease start day, with a 7 day grace period before it is overdue. The `rentStatus`, `nextDueDate` and `balance` stored on tenant documents go stale, so always recalculate.

**Automations.** Vercel Cron calls `/api/cron/automations` twice each morning (`vercel.json`), with `Authorization: Bearer $CRON_SECRET`. `runDailyAutomations` in `src/lib/automation/runner.ts` plans each tenant's messages with the pure `planTenantMessages` (`planner.ts`, also used for the "Coming up" preview), claims each one in `automation_sends` with a document create so it is sent at most once, then sends through `deliverToTenant` (`deliver.ts`), which reserves usage and writes `messagelogs`. Settings are per landlord in `automation_settings`, cleaned by `sanitizeAutomationSettings` on every save and read. Everything is off until the landlord switches it on at `/automations`. Payment receipts go through the `sendPaymentReceipt` action when a payment is logged. Every SMS send records its provider id in `sms_messages`, which is how `/api/messaging/webhook` matches delivery reports to logs, and the number's latest sender in `sms_contacts`, which is how an incoming reply finds its landlord (`findSmsSender` in `src/lib/sms-routing.ts`). Never scan every tenant to route a message. The run stops starting messages at its deadline, because a claim left at `sending` is never retried, and handles a few accounts and messages at a time (`ACCOUNT_CONCURRENCY`, `MESSAGE_CONCURRENCY`).

**Load.** `ClientProviders` wraps every page, so its listeners must stay bounded: message logs are limited to the latest `RECENT_LOG_LIMIT`, and older entries load one at a time. Prefer `orderBy` with `limit` over whole-collection listeners for anything that grows with time. `reserveUsage` reuses a unit count for a minute instead of reading every property per send. Queries should use equality filters only, or have their index in `firestore.indexes.json` (deploy with `firebase deploy --only firestore:indexes`). That file also holds the TTL policies that delete documents once their `expireAt` passes.

**Trial.** New accounts stay `INACTIVE` until `/verify-email` calls `/api/subscription/trial`, which requires a verified email and allows one trial per account.

**Tax.** `src/lib/zra/rental-tax.ts` holds the rental tax rates and is the first thing to update after a Budget. ZRA has no public filing API, so landlords file on TaxOnline and record the reference in `users/{uid}/tax_returns`. Smart Invoice stays switched off until `ZRA_VSDC_BASE_URL` is set. See `docs/zra-smart-invoice.md`.

**Owner access.** `role: 'ADMIN'` gives free, unlimited access. `node scripts/grant-owner.mjs` lists admins, and passing a verified email makes that account the only one.

**Webhooks.**
- `/api/lenco/webhook` verifies `X-Lenco-Signature` over the raw body. Read it with `req.text()` before parsing.
- `/api/messaging/webhook` (Africa's Talking, which does not sign requests) requires `?token=` to match `AFRICASTALKING_WEBHOOK_TOKEN`.

**Email.** Every email is sent through `sendEmail` or `sendEmailBatch` in `src/lib/resend.ts`, and every body is built with `renderEmail` in `src/lib/email/layout.ts`, which adds the brand wordmark (`public/email/assetta-wordmark.png`). User-supplied text in email HTML must go through `escapeHtml` from `src/lib/html.ts` or `emailParagraphs`.

**Documents.** Tenant emails (invoices from `send-invoice-email.ts`, automated messages from `deliver.ts`) save a copy in the server-only `email_documents` collection under a random 128-bit token, and link to `/documents/{token}`, which renders the PDF with `src/lib/pdf/documents.ts` (jsPDF, also used in the browser). Invoice emails use the invoice saved in `users/{uid}/invoices`, never the copy the browser sends.

**Rent payment details.** Landlords set their mobile money and bank details at `/settings?tab=payments`. They are stored on the profile as `rent_payment_details`, shown on every invoice, and always passed through `sanitizeRentPaymentDetails` (`src/lib/rent-payment-details.ts`). They stand in until tenants can pay rent in the app.

**Units.** A property names its units in `unitList` (`[{ id, label }]`), and `units` always equals its length; the rules enforce that, because billing counts `units`. Tenants point at a unit with `unitId` and keep its label in `unit` for display. Use the helpers in `src/lib/units.ts` (`propertyUnits`, `occupancyByUnit`, `occupiedUnitCount`, `tenantInProperty`, `unitForTenant`) rather than comparing names. QR codes, maintenance reports and applications refer to units by `unitId`. Properties made before units had names have no `unitList` until the landlord runs "Set up units" on the property page.

**Plan features.** `planIncludes(access, feature)` in `src/lib/pricing.ts` decides what each plan gets. Build `access` with `planAccess(profile, tier)` from `src/lib/subscription-access.ts`; the tier is in the server-only `billing_profiles`, and the browser learns its features from `/api/billing/summary`. QR codes come with Portfolio and with a current free trial (`TRIAL_FEATURES`), and admins get everything.

**QR codes (being built).** A property has up to two codes, Apply and Report, stored at top-level `qr_codes/{token}`. The token is 128 random bits and is the only thing in the printed URL (`/q/{token}`), so never put a UID or property ID in a public URL or page. Only the server writes codes; owners can read their own. The QR section on the property page (`QrCodesSection`) calls the actions in `src/app/actions/qr-codes.ts`, which use `src/lib/qr/codes.ts`: one live code per property and type, kept by a transaction on its `qr_slots` document, and at most 10 new codes per type a day. Creating or replacing a code needs QR access; turning one off never does. Deleting a property turns its codes off. Links come from `qrCodeUrl` (`src/lib/qr/links.ts`), which uses `NEXT_PUBLIC_APP_URL` only if it is a public https address and otherwise https://assetta.site, so a printed code never points at localhost. `src/lib/qr/render.ts` draws codes with uqr (level Q, four-module quiet zone) for the preview, PNG and SVG, and `src/lib/qr/poster.ts` builds the A4 PDF poster. `ScanBeacon` on the public page posts to `/api/qr/scan`, which counts at most 60 scans per code an hour and keeps no visitor data. Turned-off codes get `expireAt`, and a TTL policy deletes them 400 days later. The Apply page form (`ApplyForm`) posts to `/api/qr/apply`, which checks the body with `parseApplication` (`src/lib/qr/forms.ts`, zod), resolves the token again, verifies Turnstile (`src/lib/qr/protect.ts`, fails closed without keys) and saves through `submitApplication` (`src/lib/qr/applications.ts`). One transaction handles the retry key (`qr_dedupe`), the same phone applying again within a day (counted as `repeats` on the first application), and the rate limits in `rate_limits` (`src/lib/qr/rate-limits.ts`: 5 an hour and 20 a day per address across public forms, 60 a day per code), all under salted-hash IDs. A filled hidden field (`hp`) gets a fake success. QR pages send `Referrer-Policy: strict-origin` (origin only) because Turnstile needs to know the site; `/track` pages send `no-referrer`. The Report form (`ReportForm`) posts to `/api/qr/report`, which works the same way with `parseReport` and `submitReport` (`src/lib/qr/reports.ts`). A reporter picks a named unit by ID or `UNIT_ELSEWHERE` (`reportUnit` takes the label from the property, never the form). The reporter's phone is compared with that property's tenants only (`tenantsAtProperty` in `resolve.ts`); a match sets `verified` and `tenantId`, and the answer is identical either way. A second report from the same phone within a day is its own ticket marked `repeatOf`, because handing back the first ticket's tracking link would show it to anyone who knows a resident's number. Each report gets a reference and a `/track/{token}` link (`qr_tracking`, 400-day TTL). A property's `emergencyContact` is shown on its Report page only when the owner sets it (from the QR section) and it passes `phoneKey`. Photos are not built: Firebase Storage is not set up. Applications go to `users/{uid}/tenant_applications` and reports to `users/{uid}/maintenance_tickets` with `source: 'qr'`, both created only by the server. The rules stop clients creating either and keep what a reporter or applicant sent. Applications carry `expireAt`, and a TTL policy deletes them 18 months after they arrive (`APPLICATION_RETENTION_DAYS`). Public forms must name the landlord as the data controller with a contact (Data Protection Act s64), take a consent tick that mentions storage outside Zambia (ss15, 71), and confirm the sender is 18 or over (s17). Labels, categories, statuses and limits live in `src/lib/qr/shared.ts`, and the status lists must match the rules (a unit test checks). `src/lib/qr/access.ts` decides when a printed code works: both types while the account has QR access, and Report codes for 30 more days after a Portfolio payment lapses, so residents are not cut off. Pro accounts and ended trials get the neutral page.

**Legal.** `/terms` and `/privacy` come from the legal pack drafted for a Zambian lawyer's review; change the pack and the pages together, and never claim compliance. Company details live in `src/lib/legal/company.ts` (blank values are left off the pages). Raising `LEGAL_VERSION` there makes every account holder accept again through `LegalConsentPrompt`. The `acceptLegalTerms` action records consent in `legal_consent` and `legal_consent_history`, which the rules keep server-only so they can prove consent (Data Protection Act s15(4)); sign-up calls it right after creating the profile. Settings, Your data offers a JSON download (ss58, 65) and a deletion request (`requestAccountDeletion`, s60), which emails the owner to carry it out within 30 days. Every tenant email ends with `tenantRightsFooterHtml`, and a tenant's first SMS carries the rights notice (`withFirstSmsNotice`, flag `privacyNoticeSentAt` on the tenant), as s61(5) requires. Section 51(1) keeps personal data at least a year after its purpose ends, so no TTL on personal data is shorter than 400 days. Never add fields for sensitive personal data (race, marital status, sex, religion, health and the rest in s2), which may not leave Zambia (s70(3)). The database is in us-central1, so storage abroad rests on consent plus the Commissioner's authorisation under ss70–71.

## Data model quirks

- Tenants link to properties by `propertyId`, falling back to the property name (`Tenant.property`) for older tenants. Use `tenantInProperty`. Renaming a property updates its tenants' names.
- Older properties have only a unit count (`units`) and no `unitList`; their tenants have a free-text `unit` and no `unitId`.
- `rent_payment_details` on the profile is written only by `saveRentPaymentDetails`, which emails the owner about every change and allows 20 changes per Lusaka day (the counter lives in the same field); the rules block the browser from writing it.
- Tenant photos are stored in the tenant document as small data-URL thumbnails. Keep them small: every page loads every tenant.
- `MaintenanceTicket` exists in the types and rules, but no UI uses it yet.
- A Firestore listener that the deployed rules refuse sends the whole app to the global error page, because `FirebaseErrorListener` rethrows the error. Deploy the rules for a new client query before the code that runs it ships, or read through a server action, as the QR section does.
- `src/dataconnect-generated` and `dataconnect/` are starter output that the app does not use.

## Environment variables

Set on Vercel, and in `.env.local` for local work: `FIREBASE_SERVICE_ACCOUNT_KEY`, `LENCO_SECRET_KEY`, `LENCO_WEBHOOK_SIGNATURE_KEY`, `LENCO_IS_SANDBOX`, `NEXT_PUBLIC_LENCO_PUBLIC_KEY`, `NEXT_PUBLIC_LENCO_IS_SANDBOX`, `AFRICASTALKING_API_KEY`, `AFRICASTALKING_USERNAME`, `AFRICASTALKING_SENDER_ID`, `AFRICASTALKING_WEBHOOK_TOKEN`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `NEXT_PUBLIC_APP_URL`, `CRON_SECRET` (without it, automations never run). `TURNSTILE_SECRET_KEY` (Cloudflare Turnstile; without it public QR forms refuse every submission). The assetta.site widget's public site key is built in (`ASSETTA_TURNSTILE_SITE_KEY` in `src/lib/qr/protect.ts`), and the server accepts a token only if Cloudflare reports the form's action and a hostname in `turnstileHostnames`. Optional: `TURNSTILE_SITE_KEY` (overrides the built-in key; previews use Cloudflare's test keys, which skip the action and hostname checks), `TURNSTILE_HOSTNAMES` (comma-separated, overrides the hostnames taken from the site address), `ZRA_VSDC_BASE_URL`, `ZRA_VSDC_PROXY_TOKEN`, `PUBLIC_FORM_HASH_SECRET` (salt for hashed addresses and phones; otherwise derived from the service account key) and, in development only, `TURNSTILE_DISABLED=true`.

## Security

The owner wants security reviewed at every stage, including on work that was not requested as security work. Fix problems in the code when you find them and report what changed. Deploying and changing production settings still need the owner's go-ahead.
