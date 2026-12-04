import { type TestSellerOptions } from "./test-request.js";
export type TestResult = {
    id: string;
    ok: boolean;
    message: string;
};
/**
 * Runs the whole contract against a seller: wrong passes, a price, one test purchase with two buyers, and its end. It
 * uses only web standards. Any seller in any language must pass every step.
 */
export declare function testSeller(options: TestSellerOptions): Promise<TestResult[]>;
