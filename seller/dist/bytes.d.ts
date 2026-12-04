/** Base64 without URL changes, as Standard Webhooks uses it. */
export declare const base64: (bytes: Uint8Array) => string;
export declare const base64url: (bytes: Uint8Array) => string;
export declare function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string>;
/** Takes the same time wherever the two differ. */
export declare function sameText(a: string, b: string): boolean;
/** Reads the exact bytes, and stops as soon as there are more than 256 KB. Undefined when there are. */
export declare function readBytes(message: Request | Response): Promise<Uint8Array<ArrayBuffer> | undefined>;
