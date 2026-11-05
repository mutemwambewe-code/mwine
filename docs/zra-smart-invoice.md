# Connecting Assetta to ZRA Smart Invoice

Assetta's Smart Invoice code follows ZRA's VSDC API specification of 2 October 2026. It stays switched off until `ZRA_VSDC_BASE_URL` is set, so the app deploys and works without it.

## How the connection works

The VSDC is not a cloud API. It is a Java service that ZRA issues after approval, and the integrator hosts it.

```
Assetta on Vercel  ->  HTTPS proxy with a token  ->  VSDC (Tomcat, Java 8+)  ->  ZRA Smart Invoice
```

Vercel cannot run the VSDC, so it needs its own small server. The VSDC has no login of its own, and it holds the keys that sign fiscal invoices. Never expose it directly to the internet.

## Steps

1. Sign up with your TPIN at https://sandboxportal.zra.org.zm/ and apply for a VSDC service. ZRA replies by SMS.
2. Download the VSDC WAR file from Device Management on the portal.
3. Deploy it to Tomcat 9 on a small Linux server, bound to localhost only.
4. Put nginx in front of it with HTTPS. Reject any request without `Authorization: Bearer <token>`.
5. Set these on Vercel, then redeploy:
   - `ZRA_VSDC_BASE_URL`, the HTTPS proxy address including the VSDC path
   - `ZRA_VSDC_PROXY_TOKEN`, the same token as nginx
6. Open Tax in Assetta, connect your device, and issue a test invoice.
7. Complete ZRA's Developers Self Check-list and User Acceptance Testing.
8. After ZRA approves, repeat with a production VSDC and update the landing page, which describes this as in development.

## Questions to put to ZRA

- **Serving other landlords.** Each call names a TPIN, branch and device, but the specification does not say whether one VSDC can serve many taxpayers. The answer decides the hosting cost per customer. Until it is confirmed, treat this as a connection for one TPIN.
- **Approved vendor status.** Find out whether Assetta must join the Approved Invoicing Systems list to serve customers.
- **Rental category.** Assetta sends rent from landlords who are not VAT registered under tax type `TOT`, which ZRA defines for turnover from taxpayers not registered for VAT. Confirm this for rental tax in the sandbox.

## Still to build before UAT

- Print the QR code on the invoice. ZRA's verification link is stored and shown on the Tax page today.
- Add the receipt number, SDC ID and signature to emailed and PDF invoices.
- Capture the tenant's TPIN, which is needed for tenants who claim VAT.

## Tax filing

ZRA publishes no API for filing rental income tax returns. Landlords file and pay on TaxOnline, and Assetta prepares the figures and records the reference. If ZRA offers filing access to integrators, this is the place to connect it.
