# Payments

This guide explains how LOVELIT takes payment for its optional packs, what has and has not been tested, and what you must do before taking real money.

Everything free in LOVELIT works with no payment provider at all. Payments only matter if you want to sell the premium packs listed in the shop.

## Status: read this first

| Part | What it is | How far it was tested |
| --- | --- | --- |
| Shop with checkout switched off (`PAYMENTS_PROVIDER=none`) | The shop can be browsed and priced; checkout says it is not switched on. This is the default in production. | Integration and browser tests. |
| Development simulator (`PAYMENTS_PROVIDER=simulator`) | A labelled stand-in so the whole shop can be tried without money. | Unit, integration and browser tests, including the failure, retry, replay and refund paths. |
| Razorpay adapter (`PAYMENTS_PROVIDER=razorpay`) | Creates orders, opens Razorpay's hosted checkout, verifies signed webhooks and asks Razorpay's API to confirm a payment. | Integration tests against a local test double that copies the request and response shapes in Razorpay's public documentation. That proves the adapter's own logic. **It proves nothing about Razorpay itself.** |
| Real payments with Razorpay | A merchant account, live keys, real money. | **Not tested. No Razorpay account was used to build LOVELIT.** |

Do not describe the Razorpay integration as working until you have run Razorpay's test mode end to end with your own test keys and passed the checklist in "Test with Razorpay test mode" below. Do that before live mode, and keep the checklist's results.

Payment is a separate decision from the rest of the product. LOVELIT does not integrate the open-source YouPI-PG gateway. It was audited and rejected for this use; the reasons are in [SECURITY_AUDIT_YOUPI_PG.md](SECURITY_AUDIT_YOUPI_PG.md).

## How a purchase works

```
Browser                         LOVELIT server                        Payment provider
-------                         --------------                        ----------------
Add to cart  ----------------->  stores the product id only
Check out    ----------------->  prices the cart from the database,
                                 creates the order (integer paise)
                                 asks the provider for an order  ---->  creates its own order
             <-----------------  order + public checkout values
Pay in the provider's window ------------------------------------->   takes the payment
                                                                       (card, UPI and so on are
                                                                        entered with the provider,
                                                                        never with LOVELIT)
                                 <---- signed webhook (raw body) ----  payment.captured
                                 checks signature, order, amount,
                                 currency, merchant, duplicates
                                 then, in ONE transaction:
                                   payment captured, order paid,
                                   receipt number, entitlements
Confirm      ----------------->  also asks the provider's API
                                 (server to server) and processes
                                 what it says
Shows "paid" only when the order record says paid
```

The rules that matter:

1. **The browser can never prove a payment.** A success message in the browser only makes the server ask the provider. Access is granted only from a verified fact: a webhook whose signature checks out against the raw request body, or an answer from the provider's API to a request the server authenticated with its own secret. The signature that Razorpay's checkout hands to the browser is not used as proof.
2. **The server sets every price.** The browser sends a product id. Prices are integer paise in the `products` table, the order total is computed on the server, and the amount sent to the provider is the stored order total.
3. **Money is integer paise, currency INR only.** There is no floating-point money in the code. Product prices are integers between 0 and 100,000,000 paise in INR, which the database enforces with CHECK constraints; the order route refuses a total of zero or less, and the database refuses a negative order total. Order and payment currency is set by the server to INR and compared again when an event arrives.
4. **A payment event is accepted only when everything matches.** The provider order reference must be one LOVELIT created, and the event's amount, currency and merchant account must equal what LOVELIT stored. Anything else is recorded with a named outcome and grants nothing.
5. **Each event counts once.** `payment_events` has a unique key on provider and event id, so a replayed or simultaneous delivery cannot grant twice. A repeated payment for an order that is already paid is recorded as `duplicate_capture` for an administrator to refund; it grants nothing new.
6. **Fulfilment is atomic.** Recording the event, marking the payment and order, issuing the receipt number, granting the collections and clearing the cart happen in one database transaction with no network calls inside it.
7. **Secrets stay on the server.** Razorpay's key secret and webhook secret are never sent to the browser. The browser receives only the public key id and the provider order id.
8. **LOVELIT never sees card numbers, UPI PINs or OTPs.** Those are entered in the provider's own window. Webhook bodies are not stored; only their SHA-256 hash and the ids needed to match them are.

Where each rule is enforced and tested:

| Rule | Code | Tests |
| --- | --- | --- |
| Server sets the price; browser cannot choose amount or status | `server/routes/shop.ts` | `shop.test.ts`: "the browser cannot choose the price, the amount or the status" |
| Webhook signature over the raw body | `server/payments/razorpay.ts`, `simulator.ts` | `shop.test.ts`: "a webhook without a valid signature is rejected and grants nothing"; `razorpay.test.ts`: "the signature is checked over the exact raw bytes, with the webhook secret" |
| Wrong amount, currency or merchant unlocks nothing | `server/payments/pipeline.ts` | `shop.test.ts`: "a payment for the wrong amount or currency never unlocks anything"; `razorpay.test.ts`: "an event for the wrong amount, currency or merchant account does not unlock anything" |
| Replay and simultaneous delivery grant once | `payment_events` unique key, `entitlements` unique index | `shop.test.ts`: "a correctly signed event completes the order exactly once, even when replayed", "two deliveries at the same moment still grant once" |
| The browser's word is not enough | `confirmOrder` in `service.ts` | `razorpay.test.ts`: "the browser's word is not enough: without a captured payment at Razorpay the order stays pending" |
| API answer with the wrong amount is refused | `pipeline.ts` | `razorpay.test.ts`: "a captured payment for the wrong amount is not accepted, even from the API" |
| Out-of-order events | state checks in `pipeline.ts` | `shop.test.ts` and `razorpay.test.ts`: "a failure that arrives after a success cannot undo it" and the retry case |
| Refunds take access away | `pipeline.ts` | `shop.test.ts`: "a refund takes the access away again" |
| Other people cannot read, pay for, cancel or confirm your order | `loadOrder` in `shop.ts` | `shop.test.ts`: "orders and library belong to one person only"; `razorpay.test.ts`: "another person cannot confirm someone else's order"; browser journey "shop" |
| Premium artwork is served only to owners | `server/routes/catalog.ts`, `shop.ts` | `shop.test.ts`: "premium vector artwork is not in the product listing"; browser journey "shop" |

## What the pipeline can answer

Every event ends in exactly one outcome, shown in Administration under Payment events.

| Outcome | Meaning |
| --- | --- |
| `captured` | Money arrived for the right amount; the order is paid and access granted. |
| `failed` | The attempt failed. The order stays open for another try. |
| `refunded` | A full refund. The order is marked refunded and the access it granted is revoked. |
| `duplicate` | An event id that was already processed. Nothing changed. |
| `already_captured` | A second capture event for a payment that is already captured. |
| `duplicate_capture` | A different attempt for an order that is already paid. Recorded for refund; nothing new granted. |
| `late_failure_ignored` | A failure that arrived after the payment had already succeeded. |
| `unknown_order` | An order reference LOVELIT never created. Recorded, ignored. |
| `amount_mismatch`, `currency_mismatch`, `merchant_mismatch` | The event disagrees with what was stored. Nothing is granted. Investigate these. |
| `simulated_mismatch` | A simulated event for a real payment, or the reverse, or any simulated event in production. |
| `stale` | An event that no longer applies, for example a capture after a refund. |
| `ignored` | An event type LOVELIT does not act on. |

Order states are `created`, `pending`, `paid`, `failed`, `cancelled` and `refunded`. A cancelled order whose payment is later confirmed by the provider becomes paid, because the money was taken.

Receipts are numbered `LL-<year>-<six digits>` for real payments and `SIM-<year>-<six digits>` for simulated ones, and a simulated receipt says in a bordered box that no money moved. A receipt names the seller from `MERCHANT_NAME`, `MERCHANT_ADDRESS` and `MERCHANT_TAX_ID`. **It is a receipt, not a tax invoice.** If your business must issue GST invoices, that is your responsibility and is not built in.

## The development simulator

The simulator lets you use the entire shop (cart, order, payment, success, failure, library, receipt) without a gateway. It is not a shortcut around the pipeline: a simulated "payment" produces an event signed with a key derived from the server secret, and that event goes through the same verification and processing code that Razorpay's webhooks go through.

It is switched on only by server configuration (`PAYMENTS_PROVIDER=simulator`, the default when `NODE_ENV` is not `production`). It cannot be activated from the browser. These independent guards keep it out of production:

- The configuration loader refuses `PAYMENTS_PROVIDER=simulator` when `NODE_ENV=production`.
- The simulator provider refuses to be constructed in production.
- The `/api/shop/orders/:id/simulate` endpoint answers "No such endpoint" unless the simulator is the configured provider.
- The pipeline rejects simulator events for real payments, real events for simulated payments, and every simulator event in production.
- The database records the environment it was created in and refuses to open a development database in production, and refuses to open a production database that contains simulated payments or entitlements.
- Everything it creates is flagged `simulated` in the database. The site shows a note while it is on, receipts are labelled, and Administration keeps simulated money apart from revenue.

Tests: `shop.test.ts` ("the simulator is development only", "no URL parameter, header or body flag can switch the simulator on", "a simulated payment in a production database is refused by the pipeline itself"), `security.test.ts` (database environment checks), and the browser journeys `shop` and `admin`.

The simulator proves that LOVELIT's own order, verification and unlock logic works. It cannot show that a real gateway will behave the same way.

## Setting up Razorpay

LOVELIT ships one real provider adapter, for Razorpay (India). The payment layer is provider-independent, so another gateway can be added (see "Using a different gateway").

### Accounts, onboarding and fees

What you need:

- A Razorpay account. You can create one and integrate in **test mode** straight away, with dummy data and no real money.
- To take real payments you need **live mode**, which Razorpay enables after you complete its KYC (business verification). Razorpay's quickstart states that live mode "requires KYC verification (24-48 hours)". What documents it asks for depends on your business type; Razorpay tells you during onboarding.
- A public https address for the site, because webhooks must reach your server from the internet and checkout runs on your domain.

Fees, as published in Razorpay's own pricing article (read on 2026-11-16, updated by Razorpay on 2026-11-02): a 2% platform fee on domestic cards, UPI, netbanking and wallets, plus 18% GST on that fee (2.36% in total); no setup fee and no annual maintenance charge; domestic settlement typically T+2 business days, with faster settlement available at extra cost. The same article describes a 0% platform-fee offer for new merchants who activate on or after 1 July 2026. **Fees and offers change. Check [Razorpay's pricing](https://razorpay.com/pricing/) and your own agreement before you rely on these figures.** On a Rs 19 pack, a percentage fee is small in rupees; check whether your plan has any per-transaction minimum.

LOVELIT adds no fee of its own. Hosting, a domain and a TLS certificate are separate costs (see [DEPLOYMENT.md](DEPLOYMENT.md)).

### Configure the server

Set these in the environment (see `.env.example`; never commit real values):

| Variable | Required | Meaning |
| --- | --- | --- |
| `PAYMENTS_PROVIDER` | yes | Set to `razorpay`. |
| `RAZORPAY_KEY_ID` | yes | The public key id. Starts with `rzp_test_` in test mode and `rzp_live_` in live mode. |
| `RAZORPAY_KEY_SECRET` | yes | The key secret. Shown once when you generate the key. Server only. |
| `RAZORPAY_WEBHOOK_SECRET` | yes | The secret you type into the webhook settings. This is not the key secret. |
| `RAZORPAY_ACCOUNT_ID` | recommended | Your account id (starts with `acc_`). When set, an event naming a different account is refused as `merchant_mismatch`. |
| `MERCHANT_NAME`, `MERCHANT_ADDRESS`, `MERCHANT_TAX_ID` | before real orders | Printed on receipts. Administration warns while the placeholders are unchanged. |
| `PUBLIC_BASE_URL` | yes in production | Must be https. |

If any of the three required Razorpay values is missing, the server refuses to start and says which. It does not fall back to the simulator or pretend payments are configured. In production with a key that does not start with `rzp_live_`, it starts but prints a warning that payments will run in Razorpay test mode.

Razorpay's Standard Checkout script and frame are loaded from Razorpay's own hosts, so the Content-Security-Policy adds `checkout.razorpay.com` (script and frame), `api.razorpay.com` (frame) and `lumberjack.razorpay.com` (connections), and only when Razorpay is the configured provider. This list was written from Razorpay's documentation and has not been tried against the live checkout. If the browser console shows a blocked request during your test-mode run, widen the policy deliberately in `cspFor` in `server/http.ts` and re-run the security tests.

### Create the webhook

In your Razorpay dashboard (Account & Settings, then Webhooks), add a webhook:

- URL: `https://<your PUBLIC_BASE_URL host>/api/webhooks/razorpay`
- Secret: a long random string of your own. Put the same value in `RAZORPAY_WEBHOOK_SECRET`.
- Events: `payment.captured`, `payment.failed` and `refund.processed`. Other events are acknowledged and ignored.

Razorpay's documentation says the signature is an HMAC-SHA256 of the raw request body with this secret, sent in `X-Razorpay-Signature`, and that `X-Razorpay-Event-Id` is unique per event and is the key to deduplicate on. LOVELIT does exactly that: it compares in constant time over the unparsed bytes, and falls back to a hash of the body if the event id header is missing so an exact replay is still caught. If you change the secret later, retries of older events are signed with the old one and will be refused.

A laptop is not reachable from the internet, so webhooks cannot arrive there. For a test-mode rehearsal use a staging host with a public https address, or a tunnel you control. Do not expose a development server that has the simulator on.

Generate API keys in the dashboard under Account & Settings, then API Keys, then Generate Key. Razorpay shows the key secret only once, and test and live modes have separate keys.

### Test with Razorpay test mode

Do all of this with **test** keys and **before** using live keys. Razorpay documents its test payment details; use those, and do not look for test card numbers anywhere else.

1. Start the server with the test keys. Sign in as an administrator and open Administration, then Environment. It should say Razorpay, not "simulator". The site must not show the simulated-payment note.
2. Add a pack to the cart and choose Pay. Razorpay's window should open on your domain without console errors about blocked scripts or frames.
3. Complete a test payment. The shop must show "paid" only after the order record says paid. Check the Orders tab: the order is paid and has a receipt number beginning `LL-`, and Payment events shows a `captured` outcome. The pack appears in the library.
4. Resend the same webhook from Razorpay's dashboard. The outcome must be `duplicate`, and nothing is granted twice.
5. Make a payment fail with one of Razorpay's documented failure scenarios. The order must show a failed payment, nothing may unlock, and Try again must start a fresh attempt for the same order.
6. Close the checkout window right after paying, before LOVELIT's page shows the result. Open the order from Orders and choose Check payment now. That call makes the server ask Razorpay, and it must settle the order. (The order is also settled when the webhook arrives; the page itself does not refresh on its own, so reload it.)
7. Issue a **full** refund from the dashboard. The `refunded` outcome must appear and the pack must leave the library. A partial refund is ignored on purpose and left for an administrator to handle by hand.
8. Check `/api/webhooks/razorpay` with a wrong signature (for example with curl). It must answer 400 "The webhook could not be verified." and the activity log must show `webhook.rejected`.

Record the date, the Razorpay account mode and the result of each step. Until every step passes, treat the integration as untested.

### Going live

- Replace the test keys and the webhook secret with live ones and register the webhook in live mode, which has its own webhook list.
- Replace the `MERCHANT_*` placeholders, then read the Privacy and Licensing pages in the app (`web/pages/Privacy.tsx` and `web/pages/Licensing.tsx`). They are default text that you must review and adapt for your business and jurisdiction. LOVELIT has no separate terms-of-sale page; add one if your business needs it.
- Make one small live purchase yourself and refund it, and check each step above again.
- Decide how you will handle things LOVELIT leaves to you: disputes and chargebacks (no dispute events are processed), partial refunds (ignored by the pipeline), tax invoices, and customer support for failed or duplicated payments.

## Using a different gateway

Nothing outside `server/payments/` knows about Razorpay. To add a gateway, write a module that implements `PaymentProvider` in `server/payments/types.ts`:

- `createOrder(input)` creates the gateway's order for the server-side amount and returns its reference and the public values the browser needs.
- `verifyWebhook(rawBody, headers)` returns a `VerifiedEvent` only when the signature checks out against the raw bytes, and `null` otherwise. It must never throw on hostile input.
- `fetchOrderPayments(ref)` asks the gateway (server to server, with your secret) what happened to an order, so a payment can be confirmed without trusting the browser.

Then register the provider in `server/payments/service.ts` and `server/config.ts`, and run the same pipeline tests against it. A gateway whose only proof of payment is something a customer's browser or an unauthenticated message can forge must not be connected. That is the reason YouPI-PG was rejected.

## Limits and known gaps

- Razorpay is untested against the real service (see Status).
- Only INR is supported.
- Partial refunds, disputes and chargebacks are not processed automatically.
- Receipts are not tax invoices.
- A refund revokes the pack in the library. A wish already published with those illustrations keeps working for its recipients, because the published page carries the drawings it uses.
- Guest purchases belong to the browser session that made them until that person creates or signs in to an account; clearing cookies as a guest loses the library. The cart page tells a guest that packs stay with this browser and offers to create an account.
- Webhook retries are Razorpay's responsibility. If your server is down when a webhook is sent, the customer's Check payment now action (which makes the server ask Razorpay) is the second path to settle the order. An administrator cannot trigger that check from Administration; they can grant the pack by hand and refund in Razorpay.
