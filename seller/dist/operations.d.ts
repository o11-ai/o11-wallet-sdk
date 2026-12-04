import type { z } from "zod";
import { type BuyRequest, type CheckRequest, type EndRequest, type SellerState, type StateInput, type UpdateRequest } from "./contract.js";
import type { SavedOperation, SellerStore } from "./store.js";
type Awaitable<Value> = Value | Promise<Value>;
export type Change = BuyRequest | UpdateRequest | EndRequest;
/** Aborts when o11 stops waiting, 30 seconds after the request. Stop, or finish only what can't be stopped safely. */
export type RunContext = {
    signal: AbortSignal;
};
export type ChangeActions = {
    buy: (request: BuyRequest, context: RunContext) => Awaitable<StateInput>;
    /** The purchase's state now, read from your own records. Null only when you have no record of it. Never starts anything. */
    check: (request: CheckRequest) => Awaitable<StateInput | null>;
    /**
     * Optional. Throw a `SellerRefusal` for a change you don't support. Return a state only once every change is made: o11
     * takes any valid state as confirmation.
     */
    update?: (request: UpdateRequest, context: RunContext) => Awaitable<StateInput>;
    end?: (request: EndRequest, context: RunContext) => Awaitable<StateInput>;
};
/**
 * Asked only when your code was interrupted and Check can't prove what happened. `state` is what Check returned.
 * `done`: it happened, so `state` is the answer. `not_done`: it didn't happen, nothing from the first try can still
 * happen, and it may run again. `unknown`: not sure yet, so nothing runs and o11 keeps asking. This is the default.
 */
export type Recover = (operation: Pick<SavedOperation, "id" | "action" | "purchaseId" | "buyerId">, state: SellerState | null) => Awaitable<"done" | "not_done" | "unknown">;
/** An answer that isn't a 200, and says nothing about your code. */
export declare class PlainAnswer extends Error {
    readonly status: number;
    constructor(status: number, message: string);
}
/** Nothing is sent or saved until it matches the contract and fits in 256 KB. */
export declare function checked<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema>;
/** Runs each Buy, Update and End at most once, and says who each purchase belongs to. */
export declare function createOperations(store: SellerStore, actions: ChangeActions, recover?: Recover): {
    currentState: (request: Change | CheckRequest) => Promise<SellerState>;
    runOnce(request: Change, bodyHash: string): Promise<SellerState>;
    /**
     * This buyer's purchase. Undefined when there isn't one, it belongs to someone else, or it surely never started:
     * all three look the same. Includes its state when that was just read.
     */
    findPurchase(request: CheckRequest | UpdateRequest | EndRequest): Promise<{
        state?: SellerState;
    } | undefined>;
};
export {};
