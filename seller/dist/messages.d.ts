import { type Fetch } from "./pass.js";
/** The Standard Webhooks v1 headers for one message. `timestamp` is when this try is sent. Send exactly this `body`. */
export declare function signMessage({ secret, id, timestamp, body }: {
    secret: string;
    id: string;
    timestamp: Date;
    body: string;
}): Promise<{
    "webhook-id": string;
    "webhook-timestamp": string;
    "webhook-signature": string;
}>;
/**
 * Tells o11 a purchase changed, so it runs Check soon. It never moves money, and o11 checks regularly without it. Keep
 * the same `id` when you send the same message again. Returns o11's response.
 */
export declare function notify({ url, secret, purchaseId, id, fetch: send }: {
    /** `https://go.o11.ai/v1/sellers/<your seller ID>/messages` */
    url: string;
    secret: string;
    purchaseId: string;
    id?: string;
    fetch?: Fetch;
}): Promise<Response>;
