// A complete seller with two monthly plans. Run it with: SELLER_URL=https://api.example.com/o11 bun seller.js
// Bun's SQLite keeps it to one file. On other systems, use your own database: see "Where operations are saved" in the README.
import { Database } from "bun:sqlite";
import { createSeller, microsUsd, SellerRefusal, usdMicros } from "@o11/seller";

/** @typedef {{ purchase_id: string, buyer_id: string, test: number, size: string, status: "active" | "paused" | "ended", total: string, purchase_limit: string, paid_until: string, end_at_period_end: number, report: number }} Plan */

const prices = new Map([["small", "5.00"], ["large", "12.00"]]);
const db = new Database(process.env.SELLER_DB ?? "seller.sqlite", { strict: true });
db.run("PRAGMA journal_mode = WAL");
db.run("PRAGMA synchronous = FULL");
db.run("CREATE TABLE IF NOT EXISTS o11_operation (id TEXT PRIMARY KEY, version INTEGER NOT NULL, operation TEXT NOT NULL)");
db.run(`CREATE TABLE IF NOT EXISTS plan (purchase_id TEXT PRIMARY KEY, buyer_id TEXT NOT NULL, test INTEGER NOT NULL, size TEXT NOT NULL,
  status TEXT NOT NULL, total TEXT NOT NULL, purchase_limit TEXT NOT NULL, paid_until TEXT NOT NULL, end_at_period_end INTEGER NOT NULL, report INTEGER NOT NULL)`);
// Saved together with each change, so it proves whether an interrupted one happened.
db.run("CREATE TABLE IF NOT EXISTS applied_operation (id TEXT PRIMARY KEY)");

/** @type {import("@o11/seller").SellerStore} */
const store = {
  reserve: async operation => db.query("INSERT INTO o11_operation VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING")
    .run(operation.id, operation.version, JSON.stringify(operation)).changes === 1,
  get: async id => {
    const row = /** @type {{ operation: string } | null} */ (db.query("SELECT operation FROM o11_operation WHERE id = ?").get(id));
    return row && JSON.parse(row.operation);
  },
  save: async operation => db.query("UPDATE o11_operation SET version = ?1, operation = ?2 WHERE id = ?3 AND version = ?1 - 1")
    .run(operation.version, JSON.stringify(operation), operation.id).changes === 1,
};

/** @param {Record<string, unknown>} order */
function size(order) {
  if (typeof order.size !== "string" || !prices.has(order.size)) throw new SellerRefusal(422, "Choose a small or large plan.");
  return order.size;
}
/** @param {string} chosen */
const priceOf = chosen => usdMicros(/** @type {string} */ (prices.get(chosen)));

/** The total can never go above the limit, so anything that would cost more is refused before it starts.
 * @param {bigint} total @param {string} limit */
function charge(total, limit) {
  if (total > usdMicros(limit)) throw new SellerRefusal(422, "This costs more than the approved limit.");
  return microsUsd(total);
}

/** Always finds a plan by both its purchase number and its buyer. Use this everywhere a plan is used, so it stops on time.
 * @param {{ purchaseId: string, buyer: { id: string } }} request */
function find({ purchaseId, buyer }) {
  const plan = /** @type {Plan | null} */ (db.query("SELECT * FROM plan WHERE purchase_id = ? AND buyer_id = ?").get(purchaseId, buyer.id));
  if (!plan || plan.status === "ended" || Date.parse(plan.paid_until) > Date.now()) return plan;
  // Its paid time ran out, so it pauses until a renewal, or ends if it was set to. A change raises its report number.
  const status = plan.end_at_period_end ? "ended" : "paused";
  if (plan.status === status) return plan;
  /** @type {Plan} */
  const stopped = { ...plan, status, report: plan.report + 1 };
  save(stopped);
  return stopped;
}
/** @param {Plan} plan */
function save(plan) {
  db.query(`INSERT OR REPLACE INTO plan (purchase_id, buyer_id, test, size, status, total, purchase_limit, paid_until, end_at_period_end, report)
    VALUES ($purchase_id, $buyer_id, $test, $size, $status, $total, $purchase_limit, $paid_until, $end_at_period_end, $report)`).run(plan);
}
/** @param {Plan} plan */
const stateOf = plan => ({ report: plan.report, status: plan.status, total: plan.total, currency: /** @type {const} */ ("USD"),
  limit: plan.purchase_limit, paidUntil: plan.paid_until, result: { size: plan.size } });

/** Saves a change and its operation number in one transaction.
 * @param {{ purchaseId: string, operationId: string, buyer: { id: string } }} request @param {(plan: Plan) => Partial<Plan>} change */
const changePlan = (request, change) => db.transaction(() => {
  const plan = find(request);
  if (!plan || plan.status === "ended") throw new SellerRefusal(422, "This plan has ended.");
  const changed = { ...plan, ...change(plan), report: plan.report + 1 };
  save(changed);
  db.query("INSERT INTO applied_operation VALUES (?)").run(request.operationId);
  return stateOf(changed);
}).immediate();

const handler = createSeller({
  sellerId: process.env.SELLER_ID ?? "example-plans",
  url: process.env.SELLER_URL ?? "http://localhost:3000/o11",
  // Only for testing. Leave it unset in production.
  ...(process.env.O11_KEYS_URL ? { keysUrl: process.env.O11_KEYS_URL } : {}),
  store,
  actions: {
    price({ order }) {
      const chosen = size(order), price = microsUsd(priceOf(chosen));
      return { title: `${chosen === "small" ? "Small" : "Large"} plan`, charge: "period_start", currency: "USD", maximum: price, total: price,
        period: { every: "month", count: 1 }, renews: true, expiresAt: new Date(Date.now() + 3_600_000).toISOString() };
    },
    buy: request => db.transaction(() => {
      const chosen = size(request.order);
      if (!request.paidUntil) throw new SellerRefusal(422, "This plan needs a paid-until time.");
      // A real seller would skip anything that costs money when request.test is true.
      const plan = { purchase_id: request.purchaseId, buyer_id: request.buyer.id, test: request.test ? 1 : 0, size: chosen, status: /** @type {const} */ ("active"),
        total: charge(priceOf(chosen), request.limit), purchase_limit: request.limit, paid_until: request.paidUntil, end_at_period_end: 0, report: 1 };
      save(plan);
      db.query("INSERT INTO applied_operation VALUES (?)").run(request.purchaseId);
      return stateOf(plan);
    }).immediate(),
    check(request) {
      const plan = find(request);
      return plan && stateOf(plan);
    },
    update: request => changePlan(request, plan => {
      const { limit = plan.purchase_limit, paidUntil = plan.paid_until, order, pause, resume } = request.change;
      // A new size is charged from the next renewal.
      const chosen = order ? size(order) : plan.size;
      // A later paid-until time is a renewal. Its price is added now, so it counts before the next one.
      const renewed = Date.parse(paidUntil) > Date.parse(plan.paid_until);
      return { size: chosen, purchase_limit: limit, paid_until: paidUntil, ...(renewed ? { total: charge(usdMicros(plan.total) + priceOf(chosen), limit) } : {}),
        ...(pause ? { status: "paused" } : resume || renewed ? { status: "active" } : {}) };
    }),
    end: request => changePlan(request, () => request.when === "now" ? { status: "ended" } : { end_at_period_end: 1 }),
  },
  // Each change above is one database transaction, so this is certain. If yours calls another service, ask that service
  // what happened, and return "unknown" until you are sure.
  recover: ({ id }) => db.query("SELECT 1 FROM applied_operation WHERE id = ?").get(id) ? "done" : "not_done",
});

export default { port: Number(process.env.PORT ?? 3000), fetch: handler };
