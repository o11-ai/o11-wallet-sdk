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

// src/messages.ts
var encoder = new TextEncoder;
function secretBytes(secret) {
  const [, value] = /^whsec_([A-Za-z0-9+/]+={0,2})$/.exec(secret) ?? [];
  const bytes = value && Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  if (!bytes || bytes.byteLength < 24 || bytes.byteLength > 64)
    throw new TypeError("Use the whole message secret from o11, starting with whsec_");
  return bytes;
}
async function signMessage({ secret, id, timestamp, body }) {
  if (!id || id.includes("."))
    throw new TypeError("A message ID can't be empty or contain a full stop");
  const seconds = String(Math.floor(timestamp.getTime() / 1000));
  const key = await crypto.subtle.importKey("raw", secretBytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`${id}.${seconds}.${body}`));
  return { "webhook-id": id, "webhook-timestamp": seconds, "webhook-signature": `v1,${base64(new Uint8Array(signature))}` };
}
async function notify({ url, secret, purchaseId, id = crypto.randomUUID(), fetch: send = (address, init) => fetch(address, init) }) {
  const body = JSON.stringify(messageSchema.parse({ type: "purchase.updated", purchaseId }));
  return send(configuredUrl(url, "url").href, {
    method: "POST",
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json", ...await signMessage({ secret, id, timestamp: new Date, body }) }
  });
}
// src/operations.ts
class PlainAnswer extends Error {
  status;
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
var stillRunning = () => new PlainAnswer(409, "This is still running.");
var finding = () => new SellerRetryLater("We're checking what happened. Nothing was started again.");
var answerMs = timeoutMs.buy;
var runMs = 2 * answerMs;
var runningUntil = () => new Date(Date.now() + runMs).toISOString();
var isRunning = (saved) => !saved.outcome && Date.parse(saved.runningUntil) > Date.now();
function checked(schema, value) {
  const answer = schema.parse(value);
  if (new TextEncoder().encode(JSON.stringify(answer)).byteLength > maximumBytes)
    throw new Error("The answer is over 256 KB");
  return answer;
}
function proves(request, state) {
  if (request.action === "end")
    return request.when === "now" && ["ended", "cancelled", "failed"].includes(state.status);
  const { limit, paidUntil, order, terms, pause, resume } = request.change;
  return !order && !terms && !(pause && state.status !== "paused") && !(resume && state.status !== "active") && (!limit || !!state.limit && usdMicros(state.limit) === usdMicros(limit)) && (!paidUntil || !!state.paidUntil && Date.parse(state.paidUntil) === Date.parse(paidUntil));
}
function createOperations(store, actions, recover = () => "unknown") {
  async function readState({ version, buyer, test, purchaseId }) {
    try {
      const state = await actions.check({ version, buyer, ...test ? { test } : {}, action: "check", purchaseId });
      return state && checked(stateSchema, state);
    } catch (error) {
      throw error instanceof SellerRefusal ? new Error("check can't refuse", { cause: error }) : error;
    }
  }
  async function currentState(request) {
    const state = await readState(request);
    if (!state)
      throw new Error(`check returned nothing for purchase ${request.purchaseId}, which was already bought`);
    return state;
  }
  const next = (saved, outcome) => store.save({ ...saved, version: saved.version + 1, outcome });
  async function finish(saved, state) {
    if (await next(saved, { kind: "done", state }))
      return state;
    const latest = await store.get(saved.id);
    if (latest?.outcome?.kind === "done")
      return latest.outcome.state;
    throw stillRunning();
  }
  async function refuse(saved, refusal) {
    if (!await next(saved, { kind: "refused", status: refusal.status, message: refusal.message }))
      throw stillRunning();
    throw refusal;
  }
  const decide = (saved, state) => recover({ id: saved.id, action: saved.action, purchaseId: saved.purchaseId, buyerId: saved.buyerId }, state);
  async function recoverBuy(saved, request) {
    const state = await readState(request);
    if (state)
      return finish(saved, state);
    if (await decide(saved, null) === "not_done")
      return null;
    throw finding();
  }
  async function recoverChange(saved, request) {
    const state = await currentState(request), decision = proves(request, state) ? "done" : await decide(saved, state);
    if (decision === "done")
      return finish(saved, state);
    if (decision === "not_done")
      return null;
    throw finding();
  }
  function act(request, context) {
    if (request.action === "buy")
      return actions.buy(request, context);
    if (request.action === "update" && actions.update)
      return actions.update(request, context);
    if (request.action === "end" && actions.end)
      return actions.end(request, context);
    throw new SellerRefusal(422, "This isn't supported.");
  }
  const tooLate = (request) => request.action === "buy" && Date.parse(request.startBy) <= Date.now();
  const late = () => new SellerRefusal(422, "It's past the time this had to start by. Nothing was started.");
  async function run(saved, request) {
    if (tooLate(request))
      return refuse(saved, late());
    const left = Date.parse(saved.runningUntil) - runMs + answerMs - Date.now();
    let state;
    try {
      if (left <= 0)
        throw new SellerRetryLater;
      state = checked(stateSchema, await act(request, { signal: AbortSignal.timeout(left) }));
    } catch (error) {
      if (error instanceof SellerRefusal)
        return refuse(saved, error);
      if (error instanceof SellerRetryLater)
        await next(saved, { kind: "not_started" });
      throw error;
    }
    return finish(saved, state);
  }
  return {
    currentState,
    async runOnce(request, bodyHash) {
      const id = request.action === "buy" ? request.purchaseId : request.operationId;
      const operation = {
        id,
        action: request.action,
        purchaseId: request.purchaseId,
        buyerId: request.buyer.id,
        bodyHash,
        version: 1,
        runningUntil: runningUntil()
      };
      if (!tooLate(request) && await store.reserve(operation))
        return run(operation, request);
      const saved = await store.get(id);
      if (!saved)
        throw tooLate(request) ? late() : new Error("reserve returned false, but the operation isn't saved");
      if (saved.action !== request.action || saved.buyerId !== request.buyer.id || saved.bodyHash !== bodyHash)
        throw new SellerRefusal(422, "This number was already used for a different request.");
      const { outcome } = saved;
      if (outcome?.kind === "done")
        return outcome.state;
      if (outcome?.kind === "refused")
        throw new SellerRefusal(outcome.status, outcome.message);
      if (isRunning(saved))
        throw stillRunning();
      const state = outcome ? null : await (request.action === "buy" ? recoverBuy(saved, request) : recoverChange(saved, request));
      if (state)
        return state;
      if (tooLate(request))
        return refuse(saved, late());
      const again = { ...saved, version: saved.version + 1, runningUntil: runningUntil(), outcome: undefined };
      if (!await store.save(again))
        throw stillRunning();
      return run(again, request);
    },
    async findPurchase(request) {
      const saved = await store.get(request.purchaseId);
      if (!saved || saved.action !== "buy" || saved.buyerId !== request.buyer.id)
        return;
      if (saved.outcome)
        return saved.outcome.kind === "done" ? {} : undefined;
      if (isRunning(saved))
        throw stillRunning();
      const state = await recoverBuy(saved, request);
      return state ? { state } : undefined;
    }
  };
}

// src/seller.ts
function answer(status, value, headers = {}) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
function matches(claims, request) {
  const purchaseId = "purchaseId" in request ? request.purchaseId : undefined;
  const operationId = "operationId" in request ? request.operationId : request.action === "buy" ? request.purchaseId : undefined;
  return claims.act === request.action && claims.sub === request.buyer.id && claims.adr === request.buyer.address && claims.pid === purchaseId && claims.oid === operationId;
}
function readRequest(body) {
  let json;
  try {
    json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    throw new PlainAnswer(400, "Send JSON.");
  }
  const parsed = requestSchema.safeParse(json);
  if (!parsed.success)
    throw new PlainAnswer(400, "This request doesn't match the o11 seller contract.");
  return parsed.data;
}
function createSeller(options) {
  const url = configuredUrl(options.url, "url").href, { actions, onError = console.error } = options;
  passAudience(options.sellerId);
  passKeys(options);
  const { currentState, findPurchase, runOnce } = createOperations(options.store, actions, options.recover);
  async function handle(request) {
    if (request.method !== "POST")
      return answer(405, { message: "Use POST." }, { Allow: "POST" });
    const { claims, body } = await readPass(request, url, options);
    const asked = readRequest(body);
    if (!matches(claims, asked))
      throw new BuyerPassError(401, "This buyer pass is for a different request.");
    if (asked.action === "price")
      return answer(200, checked(termsSchema, await actions.price(asked)));
    if (asked.action === "buy")
      return answer(200, await runOnce(asked, claims.bsh));
    const found = await findPurchase(asked);
    if (asked.action === "check")
      return answer(200, found ? found.state ?? await currentState(asked) : notFound);
    if (!found)
      throw new PlainAnswer(404, "Purchase not found.");
    return answer(200, await runOnce(asked, claims.bsh));
  }
  return async (request) => {
    try {
      return await handle(request);
    } catch (error) {
      if (error instanceof SellerRetryLater)
        return answer(503, { message: error.message }, { "Retry-After": String(error.retryAfterSeconds) });
      if (error instanceof SellerRefusal || error instanceof PlainAnswer)
        return answer(error.status, { message: error.message });
      if (error instanceof BuyerPassError && error.status !== 503)
        return answer(error.status, { message: error.message });
      onError(error);
      return error instanceof BuyerPassError ? answer(503, { message: error.message }) : answer(500, { message: "Something went wrong." });
    }
  };
}
export {
  BuyerPassError,
  SellerRefusal,
  SellerRetryLater,
  contractVersion,
  createSeller,
  messageSchema,
  microsUsd,
  notify,
  orderSchema,
  requestSchema,
  signMessage,
  stateSchema,
  termsSchema,
  usdMicros,
  usdSchema,
  verifyBuyerPass
};
