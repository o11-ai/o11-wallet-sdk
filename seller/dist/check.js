#!/usr/bin/env node

// src/check.ts
import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { z as z3 } from "zod";

// src/contract.ts
import { z } from "zod";
var contractVersion = 1;
var maximumBytes = 256 * 1024;
var timeoutMs = { price: 1e4, check: 1e4, buy: 30000, update: 30000, end: 30000 };
var sellerIdSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/);
var usdSchema = z.string().regex(/^(0|[1-9]\d{0,8})(\.\d{1,6})?$/, "Use a USD amount such as 12.50");
function usdMicros(value) {
  const [whole = "0", fraction = ""] = usdSchema.parse(value).split(".");
  return BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
}
function microsUsd(micros) {
  return `${micros / 1000000n}.${(micros % 1000000n).toString().padStart(6, "0").replace(/0{1,4}$/, "")}`;
}
var text = (max) => z.string().trim().min(1).max(max);
var time = z.iso.datetime({ offset: true });
var termsSchema = z.object({
  title: text(200),
  summary: z.string().trim().max(1000).optional(),
  kind: z.enum(["service", "work", "goods", "resellable"]).default("service"),
  charge: z.enum(["period_start", "usage", "delivery"]),
  currency: z.literal("USD"),
  maximum: usdSchema.refine((value) => usdMicros(value) > 0n, "The most it can cost must be above zero"),
  total: usdSchema.optional(),
  lines: z.array(z.object({ label: text(120), amount: usdSchema })).max(50).optional(),
  period: z.object({ every: z.enum(["hour", "day", "month", "year"]), count: z.number().int().min(1).max(365) }).optional(),
  renews: z.boolean().default(false),
  dueAt: time.optional(),
  problemHours: z.number().int().min(0).max(2160).optional(),
  policy: z.string().trim().max(2000).optional(),
  quoteId: z.string().max(200).optional(),
  expiresAt: time
}).refine((value) => !value.renews || !!value.period, { message: "Something that renews needs a period", path: ["period"] }).refine((value) => !value.total || usdMicros(value.total) <= usdMicros(value.maximum), { message: "The price is above the maximum", path: ["total"] }).refine((value) => value.charge !== "delivery" || !value.renews, { message: "Something charged on delivery can't renew", path: ["renews"] });
var orderSchema = z.record(z.string().min(1).max(64), z.json()).refine((value) => JSON.stringify(value).length <= 16000, "Keep the order under 16 KB");
var deliverySchema = z.strictObject({
  address: z.strictObject({
    name: text(200),
    line1: text(300),
    line2: z.string().max(200).optional(),
    city: text(120),
    state: z.string().regex(/^[A-Z]{2}$/),
    postalCode: z.string().regex(/^\d{5}(-\d{4})?$/),
    country: z.literal("US")
  }).optional(),
  phone: z.string().regex(/^\+1\d{10}$/).optional(),
  instructions: z.string().max(1000).optional()
});
var base = {
  version: z.literal(contractVersion),
  buyer: z.object({
    id: z.string().min(16).max(64),
    account: z.enum(["person", "workspace"]),
    address: z.email().optional()
  }),
  test: z.literal(true).optional()
};
var price = z.object({ ...base, action: z.literal("price"), order: orderSchema, delivery: deliverySchema.optional() });
var buy = z.object({
  ...base,
  action: z.literal("buy"),
  purchaseId: z.uuid(),
  order: orderSchema,
  delivery: deliverySchema.optional(),
  terms: termsSchema,
  limit: usdSchema,
  paidUntil: time.optional(),
  startBy: time
});
var check = z.object({ ...base, action: z.literal("check"), purchaseId: z.uuid() });
var update = z.object({ ...base, action: z.literal("update"), purchaseId: z.uuid(), operationId: z.uuid(), change: z.object({
  limit: usdSchema.optional(),
  paidUntil: time.optional(),
  order: orderSchema.optional(),
  terms: termsSchema.optional(),
  pause: z.literal(true).optional(),
  resume: z.literal(true).optional()
}) });
var end = z.object({ ...base, action: z.literal("end"), purchaseId: z.uuid(), operationId: z.uuid(), when: z.enum(["now", "period_end"]) });
var requestSchema = z.discriminatedUnion("action", [price, buy, check, update, end]);
var statuses = ["pending", "active", "paused", "delivered", "ended", "cancelled", "failed"];
var stateSchema = z.object({
  report: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  status: z.enum(statuses),
  total: usdSchema,
  currency: z.literal("USD"),
  orderId: z.string().min(1).max(200).optional(),
  limit: usdSchema.optional(),
  paidUntil: time.optional(),
  items: z.array(z.object({ id: z.string().min(1).max(500), type: z.string().min(1).max(63), name: z.string().max(200).optional() })).max(200).optional(),
  result: z.json().optional(),
  receiptUrl: z.url({ protocol: /^https$/ }).max(2000).optional(),
  message: z.string().max(2000).optional(),
  lines: z.array(z.object({ label: z.string().min(1).max(120), amount: usdSchema })).max(100).optional()
});
var notFound = { status: "not_found" };
var checkSchema = z.union([stateSchema, z.object({ status: z.literal("not_found") })]);
var messageSchema = z.object({ type: z.literal("purchase.updated"), purchaseId: z.uuid() });

// src/bytes.ts
var base64 = (bytes) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
var base64url = (bytes) => base64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
async function sha256(bytes) {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}
function sameText(a, b) {
  let difference = a.length ^ b.length;
  for (let index = 0;index < a.length; index++)
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}
async function readBytes(message) {
  const reader = message.body?.getReader();
  if (!reader)
    return new Uint8Array;
  const parts = [];
  let size = 0;
  for (;; ) {
    const part = await reader.read();
    if (part.done)
      break;
    size += part.value.byteLength;
    if (size > maximumBytes) {
      await reader.cancel().catch(() => {
        return;
      });
      return;
    }
    parts.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes;
}

// src/pass.ts
import { createRemoteJWKSet, customFetch, errors, jwtVerify } from "jose";
import { z as z2 } from "zod";

// src/errors.ts
class SellerRefusal extends Error {
  status;
  name = "SellerRefusal";
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

class SellerRetryLater extends Error {
  retryAfterSeconds;
  name = "SellerRetryLater";
  constructor(message = "Try again later.", retryAfterSeconds = 30) {
    super(message);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

class BuyerPassError extends Error {
  status;
  name = "BuyerPassError";
  constructor(status, message, options) {
    super(message, options);
    this.status = status;
  }
}

// src/pass.ts
var passHeader = "O11-Buyer-Pass";
var passType = "o11-buyer-pass+jwt";
var defaultIssuer = "https://go.o11.ai";
var passSeconds = 60;
var callAction = "call";
var clockSeconds = 30;
var keysMaxAgeMs = 5 * 60000;
var claimsSchema = z2.object({
  aud: z2.string(),
  sub: z2.string().min(16).max(64),
  iat: z2.number().int(),
  exp: z2.number().int(),
  jti: z2.string().min(1).max(200),
  act: z2.string().min(1).max(100),
  ver: z2.literal(contractVersion),
  htm: z2.string(),
  htu: z2.string(),
  bsh: z2.string(),
  pid: z2.string().optional(),
  oid: z2.string().optional(),
  adr: z2.string().optional()
});
function configuredUrl(value, name) {
  const url = URL.parse(value), local = !!url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!url || url.username || url.password || !(url.protocol === "https:" || local && url.protocol === "http:"))
    throw new TypeError(`${name} needs a full HTTPS address`);
  return url;
}
function passAudience(sellerId) {
  if (!sellerIdSchema.safeParse(sellerId).success)
    throw new TypeError("sellerId needs your exact seller ID on o11");
  return `urn:o11:seller:${sellerId}`;
}
var systemFetch = (url, init) => fetch(url, init);
var keyLists = new WeakMap;
var passIssuer = ({ issuer = defaultIssuer }) => configuredUrl(issuer, "issuer").origin;
function passKeys(options) {
  const { keysUrl = `${passIssuer(options)}/.well-known/o11-buyer-keys.json`, fetch: read = systemFetch } = options;
  const url = configuredUrl(keysUrl, "keysUrl");
  const lists = keyLists.get(read) ?? new Map;
  keyLists.set(read, lists);
  const saved = lists.get(url.href);
  if (saved)
    return saved;
  const remote = createRemoteJWKSet(url, { cacheMaxAge: keysMaxAgeMs, [customFetch]: read });
  const keys = async (header, token) => {
    if (typeof header.kid !== "string")
      throw new errors.JWKSNoMatchingKey;
    try {
      return await remote(header, token);
    } catch (error) {
      if (error instanceof errors.JWKSNoMatchingKey || error instanceof errors.JWKSMultipleMatchingKeys)
        throw error;
      throw new BuyerPassError(503, "Buyer passes can't be checked right now.", { cause: error });
    }
  };
  lists.set(url.href, keys);
  return keys;
}
var invalid = (message, cause) => new BuyerPassError(401, message, { cause });
async function readPass(request, url, options) {
  const token = request.headers.get(passHeader);
  if (!token)
    throw invalid("This needs a buyer pass from o11.");
  const payload = await jwtVerify(token, passKeys(options), {
    algorithms: ["ES256"],
    typ: passType,
    issuer: passIssuer(options),
    audience: passAudience(options.sellerId),
    requiredClaims: ["sub", "exp", "jti", "act", "ver", "htm", "htu", "bsh"],
    maxTokenAge: passSeconds,
    clockTolerance: clockSeconds
  }).then((verified) => verified.payload, (error) => {
    throw error instanceof BuyerPassError ? error : invalid("This buyer pass isn't valid, or it has expired.", error);
  });
  const parsed = claimsSchema.safeParse(payload);
  if (!parsed.success || parsed.data.exp - parsed.data.iat > passSeconds)
    throw invalid("This buyer pass isn't valid.", parsed.error);
  const claims = parsed.data;
  if (claims.htm !== request.method)
    throw invalid("This buyer pass is for another method.");
  if (claims.htu !== url)
    throw invalid("This buyer pass is for another address.");
  const body = await readBytes(request);
  if (!body)
    throw new BuyerPassError(413, "Keep the request under 256 KB.");
  if (!sameText(claims.bsh, await sha256(body)))
    throw invalid("This buyer pass is for a different body.");
  return { claims, body };
}
async function verifyBuyerPass(request, options) {
  const { origin } = configuredUrl(options.origin, "origin"), { pathname, search } = new URL(request.url);
  const { claims, body } = await readPass(request, origin + pathname + search, options);
  if (claims.act !== callAction)
    throw invalid("This buyer pass is for something else.");
  if (await options.seen?.(claims.jti, new Date((claims.exp + clockSeconds) * 1000)))
    throw invalid("This buyer pass was already used.");
  return { buyerId: claims.sub, body, ...claims.oid ? { operationId: claims.oid } : {} };
}

// src/test-request.ts
class TestFailure extends Error {
}
function need(condition, message) {
  if (!condition)
    throw new TestFailure(message);
}
function createAsk(options) {
  const url = new URL(options.url).href;
  return async (request, { pass: wrong, at, padding = 0, token } = {}) => {
    const body = new TextEncoder().encode(JSON.stringify(request) + " ".repeat(padding));
    const pass = {
      sellerId: options.sellerId,
      buyerId: request.buyer.id,
      action: request.action,
      version: request.version,
      method: "POST",
      url,
      body,
      ..."purchaseId" in request ? { purchaseId: request.purchaseId } : {},
      ..."operationId" in request ? { operationId: request.operationId } : request.action === "buy" ? { operationId: request.purchaseId } : {},
      ...request.buyer.address ? { address: request.buyer.address } : {},
      ...wrong
    };
    const signed = token ? await token(pass) : await options.sign(pass, at);
    const response = await options.send(new Request(url, {
      method: "POST",
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs[request.action]),
      headers: { "Content-Type": "application/json", Accept: "application/json", ...signed === null ? {} : { [passHeader]: signed } }
    }));
    const bytes = await readBytes(response);
    need(bytes, "The answer is over 256 KB.");
    const text = new TextDecoder().decode(bytes);
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: response.status, text, json };
  };
}
var encoder = new TextEncoder;
var part = (value) => base64url(encoder.encode(JSON.stringify(value)));
async function forgePass(token, signed) {
  const [header = "", claims = ""] = token.split(".");
  const named = JSON.parse(atob(header.replaceAll("-", "+").replaceAll("_", "/")));
  if (!signed)
    return `${part({ ...named, alg: "none" })}.${claims}.`;
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const { kty, crv, x, y } = await crypto.subtle.exportKey("jwk", keys.publicKey);
  const forged = `${part({ ...named, jwk: { kty, crv, x, y } })}.${claims}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, encoder.encode(forged));
  return `${forged}.${base64url(new Uint8Array(signature))}`;
}

// src/test-seller.ts
function sorted(value) {
  return JSON.stringify(value, (_key, child) => child && typeof child === "object" && !Array.isArray(child) ? Object.fromEntries(Object.entries(child).sort(([a], [b]) => a < b ? -1 : 1)) : child);
}
var refused = (reply) => [400, 404, 422].includes(reply.status);
var finished = ["ended", "cancelled", "failed"];
var minute = 60000;
var day = 24 * 60 * minute;
function readState(reply) {
  need(reply.status === 200, `Expected a 200, but got ${reply.status}.`);
  const parsed = stateSchema.safeParse(reply.json);
  need(parsed.success, `The answer isn't a valid state: ${parsed.error?.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}.`);
  return parsed.data;
}
async function testPasses(step, ask, probe, options) {
  const otherUrl = new URL(options.url);
  otherUrl.searchParams.append("other", "1");
  const wrong = [
    ["pass_missing", "no pass", { token: async () => null }],
    ["pass_not_signed", "a pass that isn't signed", { token: async (pass) => forgePass(await options.sign(pass), false) }],
    ["pass_key", "a pass signed with its own key", { token: async (pass) => forgePass(await options.sign(pass), true) }],
    ...options.signWrongType ? [["pass_type", "a pass of another type", { token: options.signWrongType }]] : [],
    ["pass_expired", "an expired pass", { at: new Date(Date.now() - 5 * minute) }],
    ["pass_early", "a pass from the future", { at: new Date(Date.now() + 5 * minute) }],
    ["pass_seller", "another seller's pass", { pass: { sellerId: "o11-test-other-seller" } }],
    ["pass_url", "a pass for another address", { pass: { url: otherUrl.href } }],
    ["pass_method", "a pass for another method", { pass: { method: "GET" } }],
    ["pass_body", "a pass for a different body", { pass: { body: new TextEncoder().encode("{}") } }],
    ["pass_action", "a pass for another action", { pass: { action: "price" } }],
    ["pass_buyer", "a pass for another buyer", { pass: { buyerId: crypto.randomUUID() } }],
    ["pass_purchase", "a pass for another purchase", { pass: { purchaseId: crypto.randomUUID() } }],
    ["pass_operation", "a pass for another operation", { pass: { operationId: crypto.randomUUID() } }],
    ["pass_address", "a pass for another o11 address", { pass: { address: "someone-else@example.com" } }]
  ];
  for (const [id, what, change] of wrong)
    await step(id, async () => {
      const { status } = await ask(probe(), change);
      need(status === 401, `Expected a 401 for ${what}, but got ${status}.`);
      return `Refuses ${what}.`;
    });
  await step("body_size", async () => {
    const { status } = await ask(probe(), { padding: maximumBytes });
    need(status === 413, `Expected a 413 for a body over 256 KB, but got ${status}.`);
    return "Refuses a body over 256 KB.";
  });
}
async function testSeller(options) {
  const ask = createAsk(options), results = [], supports = options.supports ?? ["update", "end"];
  const step = async (id, work) => {
    try {
      results.push({ id, ok: true, message: await work() });
    } catch (error) {
      const message = error instanceof TestFailure ? error.message : `The request failed: ${error instanceof Error ? error.message : "unknown error"}`;
      results.push({ id, ok: false, message });
    }
  };
  const account = options.account ?? "person", details = options.delivery ? { delivery: options.delivery } : {};
  const base = { version: contractVersion, test: true, buyer: { id: crypto.randomUUID(), account } };
  const withAddress = { ...base, buyer: { ...base.buyer, ...options.address ? { address: options.address } : {} } };
  const other = { ...base, buyer: { id: crypto.randomUUID(), account } };
  const purchaseId = crypto.randomUUID(), unknownId = crypto.randomUUID();
  const check = { ...base, action: "check", purchaseId };
  await testPasses(step, ask, () => ({ ...check, purchaseId: unknownId }), options);
  let terms;
  await step("price", async () => {
    const reply = await ask({ ...withAddress, action: "price", order: options.order, ...details });
    need(reply.status === 200, `Expected a 200, but got ${reply.status}.`);
    const parsed = termsSchema.safeParse(reply.json);
    need(parsed.success, `The price isn't valid: ${parsed.error?.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}.`);
    need(Date.parse(parsed.data.expiresAt) > Date.now(), "The price has already expired.");
    terms = parsed.data;
    return `Up to $${terms.maximum}.`;
  });
  if (!terms)
    return results;
  const { period, maximum } = terms, periods = { hour: day / 24, day, month: 30 * day, year: 365 * day };
  const buy = {
    ...withAddress,
    action: "buy",
    purchaseId,
    order: options.order,
    ...details,
    terms,
    limit: maximum,
    ...period ? { paidUntil: new Date(Date.now() + periods[period.every] * period.count).toISOString() } : {},
    startBy: new Date(Date.now() + 2 * minute).toISOString()
  };
  let last, limit = usdMicros(maximum), bought;
  const follow = (reply) => {
    const state = readState(reply);
    need(usdMicros(state.total) <= limit, `The total, $${state.total}, is above the $${microsUsd(limit)} limit.`);
    need(!last || state.report >= last.report, `The report number went down, from ${last?.report} to ${state.report}.`);
    need(!last || state.report !== last.report || sorted(state) === sorted(last), `Report ${state.report} changed. Raise the number whenever anything changes.`);
    return last = state;
  };
  const same = (first, again) => {
    need(first?.status === 200, "The first request needs to work before it can be repeated.");
    need(again.status === 200, `Expected the saved 200, but got ${again.status}.`);
    need(sorted(again.json) === sorted(first.json), "The repeat got a different answer. Return the saved one.");
    return "A repeat gets the saved answer.";
  };
  await step("unknown_purchase", async () => {
    const reply = await ask({ ...check, purchaseId: unknownId });
    need(reply.status === 200 && reply.json?.status === "not_found", "Check needs to say not_found for a purchase that was never made.");
    return "Check says an unknown purchase isn't found.";
  });
  await step("late_buy", async () => {
    const late = { ...buy, purchaseId: crypto.randomUUID(), startBy: new Date(Date.now() - 2 * minute).toISOString() };
    const reply = await ask(late);
    need(refused(reply), `Expected a 422 after the start-by time, but got ${reply.status}.`);
    const after = checkSchema.safeParse((await ask({ ...check, purchaseId: late.purchaseId })).json);
    need(after.data?.status === "not_found", "A late Buy was refused, but Check still found it.");
    return "Never starts after the start-by time.";
  });
  await step("buy", async () => {
    const replies = await Promise.all([ask(buy), ask(buy)]), answered = replies.filter((reply) => reply.status === 200);
    need(replies.every((reply) => reply.status === 200 || reply.status === 409), `Expected a 200 and at most one 409, but got ${replies.map((reply) => reply.status).join(" and ")}.`);
    need(answered.length, "Neither of two requests at once got an answer.");
    need(answered.every((reply) => sorted(reply.json) === sorted(answered[0].json)), "Two requests at once got different answers.");
    const state = follow(answered[0]);
    need(!finished.includes(state.status), `The test order is ${state.status}. Choose an order that works.`);
    bought = answered[0];
    return `Two requests at once make one purchase. It is ${state.status}.`;
  });
  await step("buy_repeat", async () => same(bought, await ask(buy)));
  await step("buy_changed", async () => {
    const { status } = await ask({ ...buy, limit: microsUsd(usdMicros(buy.limit) + 1000000n) });
    need(status === 422, `Expected a 422 for the same number with different details, but got ${status}.`);
    return "Refuses the same number with different details.";
  });
  await step("buy_other_buyer", async () => {
    const { status } = await ask({ ...buy, buyer: other.buyer });
    need(status === 422, `Expected a 422 for another buyer using the same number, but got ${status}.`);
    return "Refuses another buyer using the same number.";
  });
  const describe = (state) => `It is ${state.status}, and $${state.total} is owed.`;
  const checkUntil = async (done) => {
    let state = follow(await ask(check));
    for (let tries = 0;!done(state) && tries < 5; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      state = follow(await ask(check));
    }
    return state;
  };
  await step("check", async () => describe(await checkUntil((state) => state.status !== "pending")));
  const newLimit = microsUsd(limit + 1000000n);
  const update = { ...base, action: "update", purchaseId, operationId: crypto.randomUUID(), change: { limit: newLimit } };
  const end = { ...base, action: "end", purchaseId, operationId: crypto.randomUUID(), when: "now" };
  await step("other_buyer", async () => {
    const asked = [check, ...supports.includes("update") ? [update] : [], ...supports.includes("end") ? [end] : []];
    for (const request of asked) {
      const mine = { ...request, ...other, ..."operationId" in request ? { operationId: crypto.randomUUID() } : {} };
      const theirs = await ask(mine), missing = await ask({ ...mine, purchaseId: unknownId });
      need(request.action === "check" ? theirs.json?.status === "not_found" : refused(theirs), `Another buyer can use ${request.action} on this purchase.`);
      need(theirs.status === missing.status && theirs.text === missing.text, `${request.action} gives a different answer for another buyer's purchase than for one that doesn't exist.`);
    }
    return "Another buyer can't tell the purchase exists.";
  });
  const change = async (id, asked, test) => {
    let first;
    await step(id, async () => {
      if (asked.action === "update" && asked.change.limit)
        limit = usdMicros(asked.change.limit);
      const reply = await ask(asked), state = follow(reply);
      first = reply;
      test?.(state);
      return describe(state);
    });
    await step(`${id}_repeat`, async () => same(first, await ask(asked)));
  };
  if (supports.includes("update"))
    await change("update", update, (state) => need(!state.limit || usdMicros(state.limit) === usdMicros(newLimit), `The limit should be $${newLimit}, but it is $${state.limit}.`));
  if (supports.includes("pause"))
    for (const [id, pause, status] of [["pause", { pause: true }, "paused"], ["resume", { resume: true }, "active"]])
      await change(id, { ...update, operationId: crypto.randomUUID(), change: pause }, (state) => need(state.status === status, `It should be ${status}, but it is ${state.status}.`));
  if (supports.includes("end") && !(last?.status === "delivered" && !period)) {
    await change("end", end);
    await step("ended", async () => {
      const state = await checkUntil(({ status }) => finished.includes(status));
      need(finished.includes(state.status), `It is still ${state.status} ten seconds after End.`);
      return describe(state);
    });
  }
  return results;
}

// src/check.ts
var help = `Usage: o11-seller-check --url URL --seller ID --order JSON [--delivery JSON] [--supports update,pause,end]
                        [--account person|workspace] [--address EMAIL] [--issuer URL] [--port 4011]

--url       The seller's endpoint, exactly as in its settings.
--supports  The optional actions in the listing. Use --supports= for none. Defaults to update,end.

First start the seller with its keysUrl set to http://127.0.0.1:4011/keys (or your --port).
Never use that setting in production.`;
var { values } = parseArgs({ options: {
  url: { type: "string" },
  seller: { type: "string" },
  order: { type: "string" },
  delivery: { type: "string" },
  supports: { type: "string" },
  account: { type: "string", default: "person" },
  address: { type: "string" },
  issuer: { type: "string", default: "https://go.o11.ai" },
  port: { type: "string", default: "4011" },
  help: { type: "boolean" }
} });
var json = z3.string().transform((value, context) => {
  try {
    return JSON.parse(value);
  } catch {
    context.addIssue("Use JSON");
    return z3.NEVER;
  }
});
var input = z3.object({
  url: z3.url(),
  seller: sellerIdSchema,
  order: json.pipe(orderSchema),
  delivery: json.pipe(deliverySchema).optional(),
  supports: z3.string().default("update,end").transform((value) => value.split(",").filter(Boolean)).pipe(z3.array(z3.enum(["update", "pause", "end"]))),
  account: z3.enum(["person", "workspace"]),
  address: z3.email().optional(),
  issuer: z3.url().transform((value) => new URL(value).origin),
  port: z3.coerce.number().int()
}).safeParse(values);
if (values.help || !input.success) {
  console.log(values.help || !input.error ? help : `${z3.prettifyError(input.error)}

${help}`);
  process.exit(values.help ? 0 : 2);
}
var { seller, issuer, port, ...options } = input.data;
var keys = await generateKeyPair("ES256", { extractable: true });
var kid = crypto.randomUUID();
var keyList = { keys: [{ ...await exportJWK(keys.publicKey), kid, use: "sig", alg: "ES256" }] };
var server = createServer((_request, response) => response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(keyList)));
await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
var keysUrl = `http://127.0.0.1:${port}/keys`;
async function sign(pass, at = new Date, typ = passType) {
  const issued = Math.floor(at.getTime() / 1000);
  return new SignJWT({
    act: pass.action,
    ver: pass.version,
    htm: pass.method,
    htu: pass.url,
    bsh: await sha256(pass.body),
    ...pass.purchaseId ? { pid: pass.purchaseId } : {},
    ...pass.operationId ? { oid: pass.operationId } : {},
    ...pass.address ? { adr: pass.address } : {}
  }).setProtectedHeader({ alg: "ES256", typ, kid }).setIssuer(issuer).setAudience(passAudience(pass.sellerId)).setSubject(pass.buyerId).setJti(crypto.randomUUID()).setIssuedAt(issued).setExpirationTime(issued + passSeconds).sign(keys.privateKey);
}
var results = await testSeller({ ...options, sellerId: seller, send: (request) => fetch(request), sign, signWrongType: (pass) => sign(pass, new Date, "JWT") });
server.closeAllConnections();
server.close();
for (const { id, ok, message } of results)
  console.log(`${ok ? "pass" : "FAIL"}  ${id.padEnd(18)}${message}`);
var failed = results.filter((result) => !result.ok).length;
console.log(failed ? `
${failed} of ${results.length} checks failed.` : `
All ${results.length} checks passed.`);
if (results.some((result) => result.id === "price" && !result.ok))
  console.log(`If Price gets a 401 or 503, set the seller's keysUrl to ${keysUrl}, check its seller ID and url, then restart it.`);
process.exit(failed ? 1 : 0);
