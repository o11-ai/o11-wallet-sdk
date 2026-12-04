import type { SellerState } from "./contract.js";
/** One Buy, Update or End. Save the whole object as it is. */
export type SavedOperation = {
    /** The purchase number for Buy, or the operation number for Update and End. */
    id: string;
    action: "buy" | "update" | "end";
    purchaseId: string;
    buyerId: string;
    /** SHA-256 of the exact request. A repeat must match it. */
    bodyHash: string;
    /** Goes up by one each time it is saved. */
    version: number;
    /** Your code may still be running until this time. After it, with no outcome, it was interrupted. */
    runningUntil: string;
    /** `refused` is final. `not_started` means nothing happened, so the same request may run. */
    outcome?: {
        kind: "done";
        state: SellerState;
    } | {
        kind: "refused";
        status: 400 | 422;
        message: string;
    } | {
        kind: "not_started";
    };
};
/**
 * Where operations are saved, in your own database. All three must use the same up-to-date copy, never a cache or a
 * read replica: Check says "not found" when it finds nothing here, and o11 then gives the buyer's money back. Keep
 * every record for as long as you keep the purchase.
 */
export interface SellerStore {
    /**
     * Saves a new operation, in one step, before anything is started. True once it is safely saved. False, changing
     * nothing, when its `id` is already there. Of two requests at once, exactly one gets true.
     */
    reserve(operation: SavedOperation): Promise<boolean>;
    get(id: string): Promise<SavedOperation | null>;
    /**
     * Replaces a saved operation, in one step, only if its saved `version` is exactly one lower than `operation.version`.
     * False, changing nothing, when it isn't: someone else saved it first.
     */
    save(operation: SavedOperation): Promise<boolean>;
}
