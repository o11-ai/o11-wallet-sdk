import { type Delivery, type Order, type SellerRequest } from "./contract.js";
/** The same details o11's own signer takes. */
export type TestPass = {
    sellerId: string;
    buyerId: string;
    action: string;
    version: number;
    method: string;
    url: string;
    body: Uint8Array<ArrayBuffer>;
    purchaseId?: string;
    operationId?: string;
    address?: string;
};
export type TestSellerOptions = {
    sellerId: string;
    /** The exact address in the seller's `createSeller` settings. */
    url: string;
    /** What the test buys. Every request says `test: true`. */
    order: Order;
    delivery?: Delivery;
    account?: "person" | "workspace";
    /** Only for a seller that needs the buyer's o11 address. */
    address?: string;
    /** The optional actions in the seller's listing. Defaults to `update` and `end`. */
    supports?: ("update" | "pause" | "end")[];
    /** Sends one request, without following redirects. The request's signal holds its time limit. */
    send: (request: Request) => Promise<Response>;
    /** Signs a pass as o11 does. `at` is when it was signed. */
    sign: (pass: TestPass, at?: Date) => Promise<string>;
    /** Signs the same pass with the same key, but as a plain `JWT`. Without it, that check is left out. */
    signWrongType?: (pass: TestPass) => Promise<string>;
};
export type TestReply = {
    status: number;
    text: string;
    json: unknown;
};
export declare class TestFailure extends Error {
}
export declare function need(condition: unknown, message: string): asserts condition;
export type Ask = (request: SellerRequest, change?: {
    pass?: Partial<TestPass>;
    at?: Date;
    padding?: number;
    /** Replaces the signed pass. Null sends none. */
    token?: (pass: TestPass) => Promise<string | null>;
}) => Promise<TestReply>;
/** Sends one request with its pass. The same request always has the same bytes, and each try has a new pass. */
export declare function createAsk(options: TestSellerOptions): Ask;
/** A pass with the right contents that o11 never signed: signed with a key it carries itself, or not signed at all. */
export declare function forgePass(token: string, signed: boolean): Promise<string>;
