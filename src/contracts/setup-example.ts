/** The public no-context example and its backup for the manual connection test. The catalog check verifies both. */
type FirstTool = { id: string; name: string; params: Record<string, string | string[]> };
export const firstTools: readonly [FirstTool, FirstTool] = [
  { id: "crustdata.companies.identify", name: "Resolve a company from a domain, URL or name", params: { domains: ["stripe.com"] } },
  { id: "hunterio#domain-finder", name: "Find a company's domain from its name", params: { company: "Stripe" } },
];
