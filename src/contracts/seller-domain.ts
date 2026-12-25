import { z } from "zod";

/**
 * A seller shows that a domain is theirs. It never decides whether they can list or sell, and it says nothing about how
 * good a tool is. `o11`: a person at o11 confirmed it by hand, which reads the same to buyers as any other way.
 */
export const domainProofKinds = ["email", "website", "dns", "o11"] as const;
export type DomainProofKind = (typeof domainProofKinds)[number];

/** Where a seller puts their code. The file and the tag count at the domain itself or its `www`, never at a subdomain. */
export const sellerDomainFile = "/.well-known/o11-seller.txt", sellerDomainRecord = "_o11-seller";

/** The only words a buyer sees or a screen reader says, always with the domain written out. */
export const domainMark = (domain: string) => `Domain verified: ${domain}`;

/** Added for a seller whose domain another one shows too. */
export const markWaitsText = "Another seller on o11 already shows this domain, so o11 looks at both before buyers see the mark on your listing.";
/** Said wherever a seller picks another domain than their listing's. */
export const markShowsText = "The check mark shows on listings whose website is on that domain.";
/** What verifying is good for, in one or two sentences. */
export const domainWhyText = (domain: string, payoutsNeedIt: boolean) => `Show that ${domain} is yours. Buyers then see a check mark with your domain${payoutsNeedIt ? ", and your payouts can go out" : ""}.`;
/** How it was verified, as the seller reads it. */
export const domainProofText = (how: DomainProofKind, domain: string) => ({
  email: `Verified by your team's email at ${domain}.`,
  website: "Verified by the code on your website.",
  dns: "Verified by your DNS record.",
  o11: "Verified by o11.",
})[how];

const domain = z.string().min(3).max(253);
/** What one check found. Every caller (portal, seller CLI, agents) gets this and shows `domainCheckText`. Clients drop fields they don't know, so an installed CLI keeps working when a later release adds one. */
export const domainCheckSchema = z.discriminatedUnion("result", [
  /** `listings`: the names buyers see with the mark now. `waiting`: money that stops waiting for the domain. */
  z.object({ result: z.literal("verified"), domain, listings: z.array(z.string()), waiting: z.object({ amount: z.string(), inReview: z.boolean() }).nullable() }),
  /** `homeRead`: false when the home page didn't open, so nothing is said about a tag on it. */
  z.object({ result: z.literal("not_found"), domain, homeRead: z.boolean() }),
  z.object({ result: z.literal("site_refused"), domain, status: z.number().int() }),
  z.object({ result: z.literal("site_silent"), domain }),
  z.object({ result: z.literal("site_forwards"), domain, to: z.string() }),
  z.object({ result: z.literal("other_code"), domain }),
  z.object({ result: z.literal("record_name_doubled"), domain }),
  z.object({ result: z.literal("dns_unavailable"), domain }),
  z.object({ result: z.literal("shared_site"), domain }),
  z.object({ result: z.literal("no_domain") }),
  z.object({ result: z.literal("too_many_checks") }),
  /** Theirs. Another seller already shows it, so a person decides about the mark. */
  z.object({ result: z.literal("second_seller"), domain }),
  /** A person at o11 took it back, so no check brings it back by itself. */
  z.object({ result: z.literal("taken_back"), domain }),
]);
export type DomainCheck = z.infer<typeof domainCheckSchema>;

const names = (list: readonly string[]) => list.length < 3 ? list.join(" and ") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
/** Said when the website can't answer. A seller who already added the record learns that o11 doesn't see it yet. */
const dnsInstead = (domain: string) => `The DNS record works without your website, but there is none at ${sellerDomainRecord}.${domain} yet.`;
/**
 * One title and one text for each answer. They say only what is true now. `payoutsNeedIt`: whether o11 asks for a verified
 * domain before it sends payouts. While it doesn't, no text names payouts, so nobody thinks their money depends on this.
 */
export function domainCheckText(check: DomainCheck, payoutsNeedIt: boolean): { title: string; text: string } {
  switch (check.result) {
    case "verified": return { title: `${check.domain} is verified.`, text: [
      ...(check.listings.length ? [`Buyers now see the check mark on ${names(check.listings)}.`] : []),
      ...(check.waiting ? [check.waiting.inReview ? `Your ${check.waiting.amount} goes out once o11 has reviewed your first payout.` : `Your ${check.waiting.amount} goes out with the next payout run.`] : []),
    ].join(" ") };
    case "not_found": return { title: `We couldn't find the code on ${check.domain} yet.`,
      text: `File: nothing at ${check.domain}${sellerDomainFile}. ${check.homeRead ? "Tag: not on the home page." : "Tag: the home page didn't open for us."} DNS: no record at ${sellerDomainRecord}.${check.domain}. Just added it? DNS can take up to an hour.` };
    case "site_refused": return { title: `${check.domain} didn't let us read it.`,
      text: `It answered ${check.status}. Some sites block automatic visitors. ${dnsInstead(check.domain)}` };
    case "site_silent": return { title: `${check.domain} didn't answer.`,
      text: `Check that it opens in your browser, then check again. ${dnsInstead(check.domain)}` };
    case "site_forwards": return { title: `${check.domain} sends visitors to ${check.to}.`,
      text: `We only read ${check.domain} itself. Add the DNS record for ${check.domain}, or, if ${check.to} is your website now, change it in your listing.` };
    case "other_code": return { title: `There's an o11 code on ${check.domain}, but it's from another workspace.`, text: "Add yours on its own line. Both can stay." };
    case "record_name_doubled": return { title: "Almost there.",
      text: `Your record is at ${sellerDomainRecord}.${check.domain}.${check.domain}. Enter only ${sellerDomainRecord} as the name, because your DNS provider adds ${check.domain} itself.` };
    case "dns_unavailable": return { title: "We couldn't look up DNS just now.", text: "Nothing is wrong on your side. Try again in a minute." };
    case "shared_site": return { title: `${check.domain} is on a shared site.`, text: "It can't show who you are. Use a domain of your own, or ask o11." };
    case "no_domain": return { title: "Which domain is yours?", text: `${payoutsNeedIt ? "Any domain you own works for payouts. " : ""}${markShowsText}` };
    case "too_many_checks": return { title: "That was a few checks in a row.", text: "Wait a minute, then check again." };
    case "second_seller": return { title: payoutsNeedIt ? `${check.domain} is verified for your payouts.` : `${check.domain} is verified.`,
      text: `${markWaitsText} We'll email you.` };
    case "taken_back": return { title: `o11 needs to look at ${check.domain} before it can be verified again.`, text: "Ask o11, and we'll look at it." };
  }
}

/** A workspace's domains, for the portal, the seller CLI and agents. Exemptions and what staff decided are never in it. */
export const sellerDomainViewSchema = z.object({
  /** The line for the file, the content of the tag and the value of the DNS record. It isn't secret. */
  code: z.string(),
  /** `markWaits`: it is theirs, and a person decides about the mark because another seller shows the same domain. */
  verified: z.array(z.object({ domain, how: z.enum(domainProofKinds), since: z.string(), text: z.string(), markWaits: z.boolean() })),
  /** Each listing by the name buyers see. `domain` is null when its website can't show who the seller is. `dns`: see `nextDns`. */
  listings: z.array(z.object({ name: z.string(), website: z.string().nullable(), domain: domain.nullable(), dns: z.boolean(), verified: z.boolean() })),
  /** The domain to verify next, or null when every listing's is verified or none has one. */
  next: domain.nullable(),
  /** Whether a DNS record can be added for `next`. Nobody can add one at an address a host gave out, such as acme.vercel.app. */
  nextDns: z.boolean(),
  /** What this workspace asked o11 and a person still has to answer. `domain` is null when they named none. */
  request: z.object({ domain: z.string().nullable(), note: z.string().nullable(), at: z.string() }).nullable(),
  /** Whether o11 sends payouts only to sellers with a verified domain. Texts name payouts only then. */
  payoutsNeedIt: z.boolean(),
});
export type SellerDomainView = z.infer<typeof sellerDomainViewSchema>;
/** `domain`: any address on another domain the seller owns. Left out: the one in `next`. */
export const sellerDomainInputSchema = z.strictObject({ domain: z.string().trim().max(2_000).optional() });
/** `note`: anything that helps, such as who runs the website. Sent again while a request is open, it replaces the first note. */
export const sellerDomainAskSchema = sellerDomainInputSchema.extend({ note: z.string().trim().max(1_000).optional() });
/** Said once a request is sent. No answer time is promised, because nobody has set one. */
export const domainAskedText = { title: "Sent to o11.", text: "We'll email you the answer. There's nothing else to do." };
export const sellerDomainCheckedSchema = z.object({ check: domainCheckSchema, domains: sellerDomainViewSchema });

/** The three places where the code counts, or two where no DNS record can be added. One of them is enough. */
export const domainPlaces = (domain: string, code: string, dns: boolean) => ({
  file: { address: `https://${domain}${sellerDomainFile}`, content: code },
  tag: `<meta name="o11-seller" content="${code}">`,
  dns: dns ? { type: "TXT", name: sellerDomainRecord, value: code } : null,
});
