import { type ChangeActions, type Recover } from "./operations.js";
import { type PriceRequest, type TermsInput } from "./contract.js";
import { type PassOptions } from "./pass.js";
import type { SellerStore } from "./store.js";
export type SellerActions = ChangeActions & {
    /** Today's price for this order. Saves nothing. Never trust a price from the request. */
    price: (request: PriceRequest) => TermsInput | Promise<TermsInput>;
};
export type SellerOptions = PassOptions & {
    /** This endpoint's exact public address, as saved in your listing. */
    url: string;
    store: SellerStore;
    actions: SellerActions;
    recover?: Recover;
    /** Gets errors that o11 only sees as a plain 500 or 503. Defaults to `console.error`. */
    onError?: (error: unknown) => void;
};
/** One HTTPS endpoint that answers all five o11 actions. Returns a standard web handler. */
export declare function createSeller(options: SellerOptions): (request: Request) => Promise<Response>;
