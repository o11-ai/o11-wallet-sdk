import type { SellerStore } from "./store.js";
/** For tests only. It forgets everything when your code restarts, so a repeated Buy would buy twice. */
export declare function memoryStore(): SellerStore;
