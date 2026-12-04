/** Your clear no. Throw it only when nothing was started or changed. The buyer sees the message. */
export declare class SellerRefusal extends Error {
    readonly status: 400 | 422;
    name: string;
    constructor(status: 400 | 422, message: string);
}
/** Nothing was started or changed, and o11 should try the same request again later. */
export declare class SellerRetryLater extends Error {
    readonly retryAfterSeconds: number;
    name: string;
    constructor(message?: string, retryAfterSeconds?: number);
}
/**
 * The buyer pass couldn't be accepted. 401: it isn't valid for this request. 413: the body is too large. 503: o11's
 * public keys couldn't be read, so try again.
 */
export declare class BuyerPassError extends Error {
    readonly status: 401 | 413 | 503;
    name: string;
    constructor(status: 401 | 413 | 503, message: string, options?: ErrorOptions);
}
