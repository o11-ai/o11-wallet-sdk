# @o11/seller

Sell on o11 from your own code. You build one HTTPS endpoint, and o11 calls it to price, start, check, change and end purchases. This package checks who is asking, runs each change at most once, and checks your answers.

Using another language? Start with [openapi.yaml](openapi.yaml) and the [Python example](examples/python/seller.py).

## Install

```sh
npm i @o11/seller
```

Or `bun add @o11/seller`, or `deno add npm:@o11/seller`. It's ESM JavaScript with TypeScript types, and runs on Node 22 or newer, Bun, Deno and Cloudflare Workers. Its only dependencies are `jose` and `zod`.

## Quick start

```ts
import { createSeller, SellerRefusal } from "@o11/seller";

const handler = createSeller({
  sellerId: "acme",                    // Your exact seller ID on o11
  url: "https://api.acme.com/o11",     // Exactly as in your o11 settings
  store,                               // Your database. See below.
  actions: {
    price: ({ order }) => ({ title: "Small plan", charge: "period_start", currency: "USD", maximum: "5.00", total: "5.00",
      period: { every: "month", count: 1 }, renews: true, expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
    buy: (request, { signal }) => startPlan(request, signal),
    check: ({ purchaseId, buyer }) => findPlan(purchaseId, buyer.id),   // A state, or null
    update: request => changePlan(request),                             // Optional
    end: request => endPlan(request),                                   // Optional
  },
});

export default { fetch: handler };     // Bun or Workers. For Deno: Deno.serve(handler)
```

`startPlan`, `findPlan`, `changePlan` and `endPlan` are your code. For a complete, working version, see the [JavaScript example](examples/javascript/seller.js).

- `handler` takes a web `Request` and returns a `Response`. Send it only your endpoint's path. On Node, use an adapter for web handlers, such as `@hono/node-server`.
- Pass it the original body. Don't parse or change it first.
- A seller ID is 1 to 80 lowercase letters, digits, `_` and `-`, and starts with a letter or digit. A wrong ID stops `createSeller` when your code starts.
- **Keep your server's clock within 30 seconds of the real time.** A bigger difference can refuse every pass. A slow clock could also start a Buy after o11 gives the money back.
- Leave `issuer` and `keysUrl` unset in production. They default to `https://go.o11.ai` and `https://go.o11.ai/.well-known/o11-buyer-keys.json`.
- `onError` gets the errors o11 only sees as a plain 500 or 503. It defaults to `console.error`.

## The five actions

| Action | What you do |
| --- | --- |
| **Price** | Return today's price for this order. Save nothing. |
| **Buy** | Start the purchase. Its number is `purchaseId`. Never start it at or after `startBy`. If there is a `paidUntil`, stop it by then unless an Update moves it. If you support pausing, pause it, so it can continue once it's paid for. Otherwise, end it. |
| **Check** | Return the purchase's state now, from your own records. Never start anything. Return `null` only when you have no record of it. |
| **Update** | Apply everything in `change` together: `limit`, `paidUntil`, `order`, `terms`, `pause` or `resume`. Its number is `operationId`. A later `paidUntil` is a renewal, which also restarts anything that stopped at the old one. |
| **End** | End it `now`, or at `period_end`. Its number is `operationId`. |

Price and Check have 10 seconds. The others have 30, and then `signal` stops your code. If something takes longer, save it, return `pending`, and let Check report the rest. Don't leave work running that your records don't know about.

**The buyer.** `buyer.id` is random, different for every seller, and the same each time that buyer comes back in the same o11 workspace. Use it as their account ID. Always find things by both the purchase number and `buyer.id`. `buyer.address` comes only with Price and Buy, and only if you're approved to receive it. **Until a buyer's first purchase, Price has a temporary ID, `account: person` and no address**, so don't save a quote under that ID. Buy has the real ones. o11's setup test sends the same ID and address with both, so it can't find this mistake.

**Tests.** `test: true` means there's no real buyer or money, so **never charge or ship**. Don't pay for anything or record revenue either, but follow every other rule. Any of the five actions can have it. It's part of the saved request: the same number with a different `test` gets a 422.

o11 sends it in two cases:

- **When you run o11's setup test.** This places and repeats an order, then ends it if you support End. Buy has a `paidUntil` when your price has a period. If you're approved to receive addresses and o11 mail is on, the address starts with `test@`. Every test uses that same address with new buyer IDs, so don't require test addresses to be unique.
- **Every day, once you're approved.** This is one Check for a purchase that doesn't exist. Answer it as usual, with `not_found`.

## Money

Every state you return describes the whole purchase:

- **`total` is everything owed so far, after refunds.** It isn't the latest charge. Two $5.00 months are `"10.00"`. After a $2.00 refund, it's `"8.00"`.
- **Never let `total` go above `limit`.** Stop or refuse work before it would: o11 doesn't pay anything above the limit. A new `limit` replaces the old one; it isn't added to it.
- **Raise `report` whenever anything changes**, including when a purchase ends by itself. o11 uses the highest one and ignores older ones. The same number must always mean the same state.
- **Report each fixed-price period before the next renewal.** With `period_start`, add its price to `total` when the period starts, as the examples do. A renewal limit covers what you've already reported plus one more period. If you add a period's price after the next renewal, `total` can go above the limit, and **o11 won't pay the part above it**.
- **Only an `active` purchase renews.** Report `active` as soon as it starts. Don't leave it `pending`.
- **Set your own prices.** Never trust a price in `order`. Buy sends back the `terms` you gave in Price, including your `quoteId`.
- **Amounts are text in USD**, such as `"12.50"`, with up to 6 decimal places. Use `usdMicros` and `microsUsd` for exact sums, never decimal numbers.
- Return the `limit` and `paidUntil` you're enforcing. They help prove what happened after a crash.

## Where operations are saved

Every Buy, Update and End is saved before your code runs. A repeat with the same bytes gets the saved answer. The same number with different bytes, or from another buyer, gets a 422.

Your `store` needs three functions:

- **`reserve(operation)`** saves it only if its `id` is new, in one step. Return `true` only once it's safely saved. Of two requests at once, exactly one gets `true`.
- **`get(id)`** returns the saved operation, or `null`.
- **`save(operation)`** replaces it only if the saved `version` is exactly one lower, in one step. Return whether it did.

All three must use the same up-to-date data. Never use a cache, a read replica or Workers KV, and turn off Hyperdrive's query cache. If `get` misses a purchase that started, Check says `not_found`, and **o11 can give the buyer's money back**. Keep each record for as long as you keep the purchase.

Here it is for PostgreSQL with `pg`. Our tests use SQLite, so test this with your own database. Use the primary database and leave `synchronous_commit` on.

```sql
CREATE TABLE o11_operation (id text PRIMARY KEY, version integer NOT NULL, operation jsonb NOT NULL);
```

```ts
import type { SellerStore } from "@o11/seller";

const store: SellerStore = {
  reserve: async operation => (await pool.query(
    "INSERT INTO o11_operation (id, version, operation) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING RETURNING id",
    [operation.id, operation.version, JSON.stringify(operation)])).rows.length === 1,
  get: async id => (await pool.query("SELECT operation FROM o11_operation WHERE id = $1", [id])).rows[0]?.operation ?? null,
  save: async operation => (await pool.query(
    "UPDATE o11_operation SET version = $2::integer, operation = $3 WHERE id = $1 AND version = $2::integer - 1 RETURNING id",
    [operation.id, operation.version, JSON.stringify(operation)])).rows.length === 1,
};
```

`memoryStore` in `@o11/seller/testing` is only for tests. It forgets everything when it restarts.

## If your code is interrupted

After a crash, or any error other than the two below, nobody knows whether the work happened. Your code isn't simply run again. Repeats get a 409 until 60 seconds after it started. Then:

1. The package calls your `check`. If it returns a state after Buy, Buy worked. A matching `limit`, `paidUntil`, pause or resume proves an Update. `ended`, `cancelled` or `failed` proves End now.
2. A new order, new terms or ending at `period_end` can't be proven that way. Neither can a Buy that `check` can't find. For those, it calls your optional `recover(operation, state)`:

| Return | Only when |
| --- | --- |
| `"done"` | It happened, and `state` is the right answer. For Buy, there must be a state. |
| `"not_done"` | It didn't happen, **and nothing from the first try can still happen**. It may run again. Buy still can't start at or after `startBy`. |
| `"unknown"` | You aren't sure. Nothing runs, and o11 gets a 503. **This is the default.** |

Save each change and its operation number in one database transaction, as the JavaScript example does. `recover` can then look for that number. If you call another service, use the operation number as its idempotency key, and ask that service what happened before you answer.

**o11 takes any valid state you return from Update as proof that the whole change happened**, even if its `limit` or `paidUntil` is different. After a crash, use `recover` for anything the state can't prove. If you aren't sure, return `"unknown"`, so o11 gets a 503. Never return the old state, or refuse, just to get past it. Save every part of a change together, including a renewal's price, so a state can't show only half of it.

To settle an unknown Buy, make `check` report what really happened, such as `failed` with a total of `"0"`. To settle an unknown Update or End, use `recover`. Never delete the saved operation.

## Errors

Throw one of these **only when nothing was started or changed**:

- `new SellerRefusal(422, "That size is sold out.")` is your final no. Use 400 or 422. The answer is saved. Buyers can see the message, and o11 keeps the first 300 characters.
- `new SellerRetryLater("Try again soon.", 60)` sends a 503. The same request can run again.

Don't refuse in `check`. That becomes a 500, so it can't be mistaken for a refused purchase.

| Answer | Why | What o11 does |
| --- | --- | --- |
| 400 | Invalid request, or your refusal | Takes it as a clear no. |
| 401 | Missing, expired or wrong pass | Takes it as a clear no. Check your seller ID, `url` and clock. |
| 404 | Update or End for a purchase this buyer doesn't have | Takes it as a clear no. It's the same when another buyer has that purchase. |
| 405 | Not a POST | o11 always sends a POST, so check your routing. |
| 409 | Still running | Asks again. |
| 413 | The request is over 256 KB | Takes it as a clear no. |
| 422 | Your refusal, a late Buy, a reused number, or an action you don't have | Takes it as a clear no. |
| 500 | Your code failed, or its answer was invalid or over 256 KB | Asks again. It may have worked, so o11 never assumes it didn't. |
| 503 | Not now, not sure yet, or o11's keys can't be read | Asks again, after `Retry-After` if there is one. |

o11 also asks again after a 429, any other 5xx, a timeout, a redirect or an invalid answer. It follows `Retry-After` for up to an hour, and it doesn't follow redirects.

**Buy.** An error alone never gives the buyer's money back, and neither does a refusal.

1. o11 repeats the same Buy until `startBy`, about 2 minutes after it saved the order. Then it uses Check.
2. If Check returns a state, o11 uses that.
3. `not_found` means the purchase never started only if o11 **sent** that Check at least 60 seconds after `startBy`. The buyer then gets their money back. Those 60 seconds allow for your clock being up to 30 seconds off, and for a Buy still on its way for up to 30 more. They don't give you extra time: **never start a Buy at or after `startBy`**.

**Update.** If no earlier try was unclear, one 400 or 422 drops the change. After an unclear answer, such as a 409, 5xx or timeout, it takes three in a row with the same status. Any other answer starts that count again. Other refusals, such as a 401 or 404, are tried again. If o11 drops a renewal, it ends the purchase when the paid period ends. Either way, o11 still covers the highest limit it sent, in case you're already using it. Keep following the last limit you accepted.

## Keys

Each pass works for one request, for 60 seconds. Only o11 can sign one, and it names the buyer, your seller ID, the method, the exact address and the exact body.

**You don't need to do anything when o11 changes its keys.** The package looks up a new key when it first sees one, at most every 30 seconds. It keeps the list for 5 minutes, and o11's page can be cached for another 5. So a removed key stops working within 10 minutes. If the list can't be read, the answer is a 503, and nothing runs. Never save a key in your settings, or use a key or key address from inside a pass.

## Other private actions

Use `verifyBuyerPass` for anything else buyers do through o11, such as reading their own files:

```ts
import { BuyerPassError, verifyBuyerPass } from "@o11/seller";

try {
  const { buyerId, operationId, body } = await verifyBuyerPass(request, { sellerId: "acme", origin: "https://api.acme.com", seen });
  // Use only this buyer's things. Read `body`, because the request's own body is already used.
} catch (error) {
  if (error instanceof BuyerPassError) return new Response(error.message, { status: error.status });
  throw error;
}
```

- Set `origin` yourself. Never build it from the `Host` header. The path and query must be exactly what o11 called, so don't rewrite them first.
- These passes always have the action `call`, and `verifyBuyerPass` refuses any other. A pass for one of the five actions never works here, and these never work there.
- `operationId` is this call's number on o11. Each call gets its own, so it also works as an idempotency key.
- A pass proves who the buyer is, not what they own. Look everything up by `buyerId`.
- A pass could be used again until it expires. `seen(passId, expiresAt)` stops that: in one step, save the ID until `expiresAt`, and return `true` if it was already there. **You need it for anything that makes a change without its own operation number.** Use it for very private reads too.
- If you pass your own `fetch`, use the same function each time. Otherwise, the keys are read again for every request.

## Tell o11 something changed

o11 checks by itself. To have it check sooner, send a message after you save a change:

```ts
import { notify } from "@o11/seller";

const response = await notify({ url: "https://go.o11.ai/v1/sellers/acme/messages", secret: process.env.O11_MESSAGE_SECRET!, purchaseId, id });
```

A message only asks for a Check. It never moves money, so raise `report` first.

- **202** means o11 has it. If the request fails, or you get a 429 or 5xx, send it again with the **same `id`**. Save your own `id` first: it can be up to 200 characters, with no full stops. Each try gets a new time and signature.
- **400** means the message isn't valid. **401** means the secret is wrong, or your clock is more than 5 minutes off. **404** means it isn't your purchase. Fix the problem before you try again.
- Keep the secret on your server. After you make a new one, the old one works for one more day. Only two can work at once, so you may need to remove one first. If a secret leaks, make a new one, switch to it, then remove the old one straight away.
- To send messages another way, `signMessage({ secret, id, timestamp, body })` returns the [Standard Webhooks](https://www.standardwebhooks.com) headers. Send exactly the `body` you signed.

## Test it

The package includes the test command `o11-seller-check` and complete [JavaScript](examples/javascript/seller.js) and [Python](examples/python/seller.py) examples. First, copy the JavaScript example and start it with a test key address. It needs Bun, for its SQLite database:

```sh
cp node_modules/@o11/seller/examples/javascript/seller.js .
SELLER_DB=/tmp/o11-test.sqlite O11_KEYS_URL=http://127.0.0.1:4011/keys bun seller.js
```

In another terminal, run every check:

```sh
npx o11-seller-check --url http://localhost:3000/o11 --seller example-plans --order '{"size":"small"}' --supports update,pause,end
```

`bunx o11-seller-check` works too. The command runs on Node 22 or newer, Bun and Deno.

For your own seller, set `keysUrl` to `http://127.0.0.1:4011/keys` and use your own address, seller ID and order. **Never use that key address in production.** Each run makes a new key, so restart your seller or wait 30 seconds between runs.

It tries bad passes and changed requests, sends two Buys at once, repeats each change and tries another buyer. It also checks totals and report numbers, then ends the order if you support End. Every request has `test: true`. It can't crash your code halfway through, so test your store and `recover` yourself. Run `npx o11-seller-check --help` for every option. It exits with 0 if everything passed, 1 if a check failed, and 2 if an option is wrong.

To run the same checks from code, use `testSeller` in `@o11/seller/testing`. You give it `send` and `sign`, and it returns a list of `{ id, ok, message }`. It doesn't use any Node-only features.

The Python example needs Python 3.11 or newer. Start it like this, then run the same check:

```sh
cp node_modules/@o11/seller/examples/python/*.py .
python3 -m pip install "PyJWT[crypto]>=2.15.1"
SELLER_DB=/tmp/o11-python-test.sqlite O11_KEYS_URL=http://127.0.0.1:4011/keys python3 seller.py
```

In production, run either example behind HTTPS, and set `SELLER_ID`, `SELLER_URL` and `SELLER_DB`. Leave `O11_KEYS_URL` unset. `PORT` defaults to 3000. If your work calls another service, read the Python example's comments first: its single database transaction can't cover that service.
