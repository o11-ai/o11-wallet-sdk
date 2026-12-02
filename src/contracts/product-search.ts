import { z } from "zod";

export const productSearchInputSchema = z.strictObject({
  query: z.string().trim().min(1).max(300).describe("What the buyer wants, in their words, such as \"ceramic coffee mug\"."),
  limit: z.number().int().min(1).max(10).default(5),
  maxPriceMinor: z.string().regex(/^(0|[1-9]\d{0,8})$/).optional().describe("Leave out anything above this price, in integer USD cents. Sellers that price each order stay in."),
});
export type ProductSearchInput = z.infer<typeof productSearchInputSchema>;
/** Sold through o11 and paid from the wallet. Pass its seller and order to get_purchase_price. */
const sellerProductSchema = z.object({ seller: z.object({ id: z.string(), name: z.string(), website: z.string() }), title: z.string(), description: z.string(),
  /** The least one order or period can cost. Null when the seller prices each order. */
  fromUsd: z.string().nullable(),
  /** What to send as `order`. For a seller's own code, an order it accepted in its test: change it to what the buyer wants. */
  order: z.record(z.string(), z.json()) });
export type SellerProduct = z.infer<typeof sellerProductSchema>;
/** An outside shop's product. The person pays the store on its own site. */
const storeProductSchema = z.object({
  id: z.string(), title: z.string(), variant: z.string().nullable(), priceMinor: z.string(), currency: z.literal("USD"), available: z.boolean(),
  store: z.object({ name: z.string(), domain: z.string() }), imageUrl: z.string().nullable(),
  /** The store's own product page. Null when it could not be found. */
  productUrl: z.string().nullable(),
  /** The store's home page, to find the item by its title. */
  storeUrl: z.string(),
});
export type StoreProduct = z.infer<typeof storeProductSchema>;
export const productSearchResultSchema = z.object({ offers: z.array(sellerProductSchema), stores: z.array(storeProductSchema), note: z.string().optional() });

const money = z.object({ amount: z.number().int().nonnegative(), currency: z.string() });
const catalogSchema = z.object({ products: z.array(z.object({
  id: z.string(), title: z.string(),
  media: z.array(z.object({ url: z.string() })).optional(),
  variants: z.array(z.object({
    id: z.string(), title: z.string().optional(), price: money, availability: z.object({ available: z.boolean() }).optional(),
    seller: z.object({ name: z.string(), domain: z.string(), url: z.string().optional() }),
    media: z.array(z.object({ url: z.string() })).optional(),
  })),
})) });
const rpcSchema = z.object({ result: z.object({ structuredContent: z.unknown(), isError: z.boolean().optional() }) });
const suggestSchema = z.object({ resources: z.object({ results: z.object({ products: z.array(z.object({
  title: z.string(), url: z.string(), price: z.string().optional() })) }) }) });

const CHANNEL3_UCP = "https://ucp.trychannel3.com/mcp";
/** An agent waits for this search, so a slow shop is left out instead. Most answer in half these times or less. */
const catalogMs = 5000, linkMs = 1000, linksMs = 1500;
/** A Worker waits on six connections at once and queues the rest, so each shop's time starts when it's really asked. */
const linksAtOnce = 5;
/** The most of one answer o11 reads. Anyone can be a shop, and a Worker has 128 MB for everyone using it. */
const catalogBytes = 4_000_000, shopBytes = 1_000_000;

/** An answer's JSON, or null when it's too big, stops early or isn't JSON. */
async function readJson(response: Response, most: number): Promise<unknown> {
  const reader = response.body?.getReader(), decoder = new TextDecoder();
  if (!reader) return null;
  try {
    let text = "", size = 0;
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      size += part.value.byteLength;
      if (size > most) return null;
      text += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch { return null; } finally { await reader.cancel().catch(() => {}); }
}
const host = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function homePage({ url, domain }: { url?: string; domain: string }) {
  const page = url && URL.canParse(url) ? new URL(url) : null;
  return page?.protocol === "https:" ? page.origin : `https://${domain}`;
}

/** Channel3's cross-store catalog through its keyless UCP endpoint. Each store's offer is one result. */
export async function searchCatalog(input: ProductSearchInput, request: typeof fetch = fetch) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "search_catalog", arguments: { catalog: { query: input.query, pagination: { limit: Math.min(20, input.limit * 3) } } } } });
  // The keyless tier throttles bursts, so a throttled or server error gets one more try. Both share one time limit.
  const signal = AbortSignal.timeout(catalogMs);
  let response: Response | null = null;
  for (const wait of [0, 500]) {
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    response = await request(CHANNEL3_UCP, { method: "POST", signal, body,
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" } }).catch(() => null);
    if (signal.aborted || response && response.status !== 429 && response.status < 500) break;
  }
  if (!response?.ok) throw new Error(`Product search failed with HTTP ${response?.status ?? "error"}`);
  const rpc = rpcSchema.parse(await readJson(response, catalogBytes));
  if (rpc.result.isError) throw new Error("Product search failed");
  const max = input.maxPriceMinor === undefined ? null : Number(input.maxPriceMinor);
  return catalogSchema.parse(rpc.result.structuredContent).products.flatMap(product => product.variants
    .filter(variant => variant.price.currency === "USD" && host.test(variant.seller.domain) && (max === null || variant.price.amount <= max))
    .map(variant => ({ id: variant.id, title: product.title, variant: variant.title && variant.title !== product.title ? variant.title : null,
      priceMinor: String(variant.price.amount), currency: "USD" as const, available: variant.availability?.available ?? false,
      store: { name: variant.seller.name, domain: variant.seller.domain },
      storeUrl: homePage(variant.seller),
      imageUrl: variant.media?.[0]?.url ?? product.media?.[0]?.url ?? null })));
}

const bare = (hostname: string) => hostname.replace(/^www\./, "");
/** Asks a shop, following one move between its own name with and without `www`. Any other site isn't this shop. */
async function askShop(url: URL, request: typeof fetch, ms: number) {
  const options = { signal: AbortSignal.timeout(ms), redirect: "manual" as const, headers: { accept: "application/json" } };
  const response = await request(url, options);
  const moved = response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
  if (!moved) return { response, url };
  await response.body?.cancel();
  const next = URL.canParse(moved, url) ? new URL(moved, url) : null;
  return next?.protocol === "https:" && !next.port && bare(next.hostname) === bare(url.hostname) ? { response: await request(next, options), url: next } : null;
}

/**
 * The store's own page for an offer, through Shopify's public predictive search: a product whose title matches and whose
 * price equals the catalog's. Null for non-Shopify stores and for no confident match.
 */
export async function shopifyProductUrl(offer: { title: string; priceMinor: string; store: { domain: string } }, request: typeof fetch = fetch, ms = linkMs) {
  const url = new URL(`https://${offer.store.domain}/search/suggest.json`);
  url.search = new URLSearchParams({ q: offer.title, "resources[type]": "product", "resources[limit]": "5" }).toString();
  const asked = await askShop(url, request, ms).catch(() => null);
  if (!asked) return null;
  const { response, url: site } = asked;
  if (!response.ok || !response.headers.get("content-type")?.includes("json")) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  const parsed = suggestSchema.safeParse(await readJson(response, shopBytes));
  if (!parsed.success) return null;
  const words = (text: string) => new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const wanted = words(offer.title);
  const match = parsed.data.resources.results.products.find(product => product.price !== undefined &&
    Math.round(Number(product.price) * 100) === Number(offer.priceMinor) &&
    [...words(product.title)].filter(word => wanted.has(word)).length >= Math.min(2, words(product.title).size));
  if (!match) return null;
  // The store's own answer names the page, so it needs no second request. It must stay on the store's own site.
  const page = URL.canParse(match.url, site) ? new URL(match.url, site) : null;
  return page?.origin === site.origin && page.protocol === "https:" && /^\/products\/[^/]+$/.test(page.pathname) ? `${page.origin}${page.pathname}` : null;
}

const stems = (text: string) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(word => word.length > 2).map(word => word.slice(0, 5));
/** The catalog also returns loose matches, such as rings for "E2E Plans". Keep products that share a word with the search. */
export function matchesQuery(query: string, title: string) {
  const wanted = new Set(stems(query));
  return !wanted.size || stems(title).some(stem => wanted.has(stem));
}

/** Outside stores, with each product's own page where it can be found. Those rank first. */
export async function searchStores(input: ProductSearchInput, request: typeof fetch = fetch): Promise<StoreProduct[]> {
  const offers = (await searchCatalog(input, request)).filter(offer => offer.available && matchesQuery(input.query, `${offer.title} ${offer.variant ?? ""}`))
    .slice(0, input.limit * 2);
  const links: (string | null)[] = [], until = Date.now() + linksMs;
  let next = 0;
  await Promise.all(Array.from({ length: linksAtOnce }, async () => {
    for (let index = next++; index < offers.length && Date.now() < until; index = next++)
      links[index] = await shopifyProductUrl(offers[index]!, request, Math.min(linkMs, until - Date.now()));
  }));
  const resolved = offers.map((offer, index) => ({ ...offer, productUrl: links[index] ?? null }));
  const seen = new Set<string>();
  const unique = resolved.filter(offer => {
    const key = offer.productUrl ?? `${offer.store.domain} ${offer.title} ${offer.variant ?? ""}`;
    return !seen.has(key) && !!seen.add(key);
  });
  return [...unique.filter(offer => offer.productUrl), ...unique.filter(offer => !offer.productUrl)].slice(0, input.limit);
}
