import { z } from "zod";

/**
 * A workspace's company billing details, printed on top-up invoices issued after they are saved. Past invoices keep the
 * details they were issued with. EU VAT IDs are checked with the EU's VIES service; an outage saves them as unchecked.
 */
export const taxIdTypes = ["eu_vat", "gb_vat", "ch_vat", "no_vat", "au_abn", "ca_bn", "in_gst", "us_ein", "other"] as const;
export const taxIdTypeLabels: Record<typeof taxIdTypes[number], string> = {
  eu_vat: "EU VAT", gb_vat: "UK VAT", ch_vat: "Swiss VAT", no_vat: "Norway VAT", au_abn: "Australia ABN",
  ca_bn: "Canada BN", in_gst: "India GST", us_ein: "US EIN", other: "Other",
};

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).optional().describe("Optional.");

const createBillingDetailsSchema = () => z.strictObject({
  legalName: text(200).min(1).describe("Company legal name."),
  address: z.strictObject({
    line1: text(200).min(1),
    line2: optionalText(200),
    city: text(100).min(1),
    postalCode: optionalText(20),
    region: optionalText(100),
    country: z.string().regex(/^[A-Za-z]{2}$/).describe("ISO country code, such as HR or US."),
  }),
  taxId: z.strictObject({
    type: z.enum(taxIdTypes),
    value: text(40).min(2).describe("As registered, such as HR12345678901."),
  }).nullable().optional().describe("null removes it."),
  invoiceEmail: z.email().max(254).nullable().optional().describe("Where invoices go; unset sends them to the workspace owner."),
});
// The billing form imports only the tax ID labels and values. Let it skip the validator.
export const billingDetailsSchema = /* @__PURE__ */ createBillingDetailsSchema();
export type BillingDetailsInput = z.infer<typeof billingDetailsSchema>;
