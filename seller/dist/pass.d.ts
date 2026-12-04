import { type JWTVerifyGetKey } from "jose";
import { z } from "zod";
export declare const passHeader = "O11-Buyer-Pass";
export declare const passType = "o11-buyer-pass+jwt";
export declare const passSeconds = 60;
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type PassOptions = {
    /** Your seller ID on o11. */
    sellerId: string;
    /** Who signs the passes. Defaults to `https://go.o11.ai`. */
    issuer?: string;
    /** The only place keys are read from. Defaults to `<issuer>/.well-known/o11-buyer-keys.json`. */
    keysUrl?: string;
    /** Used only to read the keys. Pass the same function each time, so the keys stay saved. */
    fetch?: Fetch;
};
export type BuyerPass = {
    /** This buyer's ID. Random, different for every seller, and the same each time they come back. */
    buyerId: string;
    /** This call's own number on o11. */
    operationId?: string;
    /** The exact bytes that were sent. The request's own body is already read. */
    body: Uint8Array<ArrayBuffer>;
};
declare const claimsSchema: z.ZodObject<{
    aud: z.ZodString;
    sub: z.ZodString;
    iat: z.ZodNumber;
    exp: z.ZodNumber;
    jti: z.ZodString;
    act: z.ZodString;
    ver: z.ZodLiteral<1>;
    htm: z.ZodString;
    htu: z.ZodString;
    bsh: z.ZodString;
    pid: z.ZodOptional<z.ZodString>;
    oid: z.ZodOptional<z.ZodString>;
    adr: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type PassClaims = z.output<typeof claimsSchema>;
/** HTTPS, or HTTP on this computer for testing. Checked when your code starts, not on the first sale. */
export declare function configuredUrl(value: string, name: string): URL;
/** Who a pass is for. A seller ID o11 could never use would refuse every buyer, so it's an error instead. */
export declare function passAudience(sellerId: string): string;
export declare function passKeys(options: PassOptions): JWTVerifyGetKey;
/** Checks the signature, then the method, the address you saved and the exact bytes. `url` never comes from the Host header. */
export declare function readPass(request: Request, url: string, options: PassOptions): Promise<{
    claims: PassClaims;
    body: Uint8Array<ArrayBuffer>;
}>;
/**
 * Checks the pass on one of your other private actions, and says who the buyer is. Use `buyerId` to find only their
 * things. Throws a `BuyerPassError`.
 */
export declare function verifyBuyerPass(request: Request, options: PassOptions & {
    /** Your public address, such as `https://api.example.com`. The path and query come from the request. */
    origin: string;
    /**
     * Saves this pass ID until `expiresAt`, and returns true if it was already saved. Both must happen in one step. Needed
     * for anything that changes something without its own operation number, and for very private reads.
     */
    seen?: (passId: string, expiresAt: Date) => Promise<boolean>;
}): Promise<BuyerPass>;
export {};
