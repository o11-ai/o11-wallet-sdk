import { z } from "zod";
export declare const contractVersion = 1;
export declare const maximumBytes: number;
/** How long o11 waits for each answer. */
export declare const timeoutMs: {
    price: number;
    check: number;
    buy: number;
    update: number;
    end: number;
};
export declare const sellerIdSchema: z.ZodString;
/** USD as text, such as "12.50". Money is never a number. */
export declare const usdSchema: z.ZodString;
/** Millionths of a dollar, for exact sums and comparisons. */
export declare function usdMicros(value: string): bigint;
/** Turns millionths of a dollar back into text. Money owed is never below zero. */
export declare function microsUsd(micros: bigint): string;
export declare const termsSchema: z.ZodObject<{
    title: z.ZodString;
    summary: z.ZodOptional<z.ZodString>;
    kind: z.ZodDefault<z.ZodEnum<{
        service: "service";
        work: "work";
        goods: "goods";
        resellable: "resellable";
    }>>;
    charge: z.ZodEnum<{
        period_start: "period_start";
        usage: "usage";
        delivery: "delivery";
    }>;
    currency: z.ZodLiteral<"USD">;
    maximum: z.ZodString;
    total: z.ZodOptional<z.ZodString>;
    lines: z.ZodOptional<z.ZodArray<z.ZodObject<{
        label: z.ZodString;
        amount: z.ZodString;
    }, z.core.$strip>>>;
    period: z.ZodOptional<z.ZodObject<{
        every: z.ZodEnum<{
            hour: "hour";
            day: "day";
            month: "month";
            year: "year";
        }>;
        count: z.ZodNumber;
    }, z.core.$strip>>;
    renews: z.ZodDefault<z.ZodBoolean>;
    dueAt: z.ZodOptional<z.ZodISODateTime>;
    problemHours: z.ZodOptional<z.ZodNumber>;
    policy: z.ZodOptional<z.ZodString>;
    quoteId: z.ZodOptional<z.ZodString>;
    expiresAt: z.ZodISODateTime;
}, z.core.$strip>;
export type Terms = z.output<typeof termsSchema>;
export declare const orderSchema: z.ZodRecord<z.ZodString, z.ZodJSONSchema>;
export type Order = z.output<typeof orderSchema>;
export declare const deliverySchema: z.ZodObject<{
    address: z.ZodOptional<z.ZodObject<{
        name: z.ZodString;
        line1: z.ZodString;
        line2: z.ZodOptional<z.ZodString>;
        city: z.ZodString;
        state: z.ZodString;
        postalCode: z.ZodString;
        country: z.ZodLiteral<"US">;
    }, z.core.$strict>>;
    phone: z.ZodOptional<z.ZodString>;
    instructions: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type Delivery = z.output<typeof deliverySchema>;
declare const price: z.ZodObject<{
    action: z.ZodLiteral<"price">;
    order: z.ZodRecord<z.ZodString, z.ZodJSONSchema>;
    delivery: z.ZodOptional<z.ZodObject<{
        address: z.ZodOptional<z.ZodObject<{
            name: z.ZodString;
            line1: z.ZodString;
            line2: z.ZodOptional<z.ZodString>;
            city: z.ZodString;
            state: z.ZodString;
            postalCode: z.ZodString;
            country: z.ZodLiteral<"US">;
        }, z.core.$strict>>;
        phone: z.ZodOptional<z.ZodString>;
        instructions: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    version: z.ZodLiteral<1>;
    buyer: z.ZodObject<{
        id: z.ZodString;
        account: z.ZodEnum<{
            person: "person";
            workspace: "workspace";
        }>;
        address: z.ZodOptional<z.ZodEmail>;
    }, z.core.$strip>;
    test: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strip>;
declare const buy: z.ZodObject<{
    action: z.ZodLiteral<"buy">;
    purchaseId: z.ZodUUID;
    order: z.ZodRecord<z.ZodString, z.ZodJSONSchema>;
    delivery: z.ZodOptional<z.ZodObject<{
        address: z.ZodOptional<z.ZodObject<{
            name: z.ZodString;
            line1: z.ZodString;
            line2: z.ZodOptional<z.ZodString>;
            city: z.ZodString;
            state: z.ZodString;
            postalCode: z.ZodString;
            country: z.ZodLiteral<"US">;
        }, z.core.$strict>>;
        phone: z.ZodOptional<z.ZodString>;
        instructions: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    terms: z.ZodObject<{
        title: z.ZodString;
        summary: z.ZodOptional<z.ZodString>;
        kind: z.ZodDefault<z.ZodEnum<{
            service: "service";
            work: "work";
            goods: "goods";
            resellable: "resellable";
        }>>;
        charge: z.ZodEnum<{
            period_start: "period_start";
            usage: "usage";
            delivery: "delivery";
        }>;
        currency: z.ZodLiteral<"USD">;
        maximum: z.ZodString;
        total: z.ZodOptional<z.ZodString>;
        lines: z.ZodOptional<z.ZodArray<z.ZodObject<{
            label: z.ZodString;
            amount: z.ZodString;
        }, z.core.$strip>>>;
        period: z.ZodOptional<z.ZodObject<{
            every: z.ZodEnum<{
                hour: "hour";
                day: "day";
                month: "month";
                year: "year";
            }>;
            count: z.ZodNumber;
        }, z.core.$strip>>;
        renews: z.ZodDefault<z.ZodBoolean>;
        dueAt: z.ZodOptional<z.ZodISODateTime>;
        problemHours: z.ZodOptional<z.ZodNumber>;
        policy: z.ZodOptional<z.ZodString>;
        quoteId: z.ZodOptional<z.ZodString>;
        expiresAt: z.ZodISODateTime;
    }, z.core.$strip>;
    limit: z.ZodString;
    paidUntil: z.ZodOptional<z.ZodISODateTime>;
    startBy: z.ZodISODateTime;
    version: z.ZodLiteral<1>;
    buyer: z.ZodObject<{
        id: z.ZodString;
        account: z.ZodEnum<{
            person: "person";
            workspace: "workspace";
        }>;
        address: z.ZodOptional<z.ZodEmail>;
    }, z.core.$strip>;
    test: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strip>;
declare const check: z.ZodObject<{
    action: z.ZodLiteral<"check">;
    purchaseId: z.ZodUUID;
    version: z.ZodLiteral<1>;
    buyer: z.ZodObject<{
        id: z.ZodString;
        account: z.ZodEnum<{
            person: "person";
            workspace: "workspace";
        }>;
        address: z.ZodOptional<z.ZodEmail>;
    }, z.core.$strip>;
    test: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strip>;
declare const update: z.ZodObject<{
    action: z.ZodLiteral<"update">;
    purchaseId: z.ZodUUID;
    operationId: z.ZodUUID;
    change: z.ZodObject<{
        limit: z.ZodOptional<z.ZodString>;
        paidUntil: z.ZodOptional<z.ZodISODateTime>;
        order: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
        terms: z.ZodOptional<z.ZodObject<{
            title: z.ZodString;
            summary: z.ZodOptional<z.ZodString>;
            kind: z.ZodDefault<z.ZodEnum<{
                service: "service";
                work: "work";
                goods: "goods";
                resellable: "resellable";
            }>>;
            charge: z.ZodEnum<{
                period_start: "period_start";
                usage: "usage";
                delivery: "delivery";
            }>;
            currency: z.ZodLiteral<"USD">;
            maximum: z.ZodString;
            total: z.ZodOptional<z.ZodString>;
            lines: z.ZodOptional<z.ZodArray<z.ZodObject<{
                label: z.ZodString;
                amount: z.ZodString;
            }, z.core.$strip>>>;
            period: z.ZodOptional<z.ZodObject<{
                every: z.ZodEnum<{
                    hour: "hour";
                    day: "day";
                    month: "month";
                    year: "year";
                }>;
                count: z.ZodNumber;
            }, z.core.$strip>>;
            renews: z.ZodDefault<z.ZodBoolean>;
            dueAt: z.ZodOptional<z.ZodISODateTime>;
            problemHours: z.ZodOptional<z.ZodNumber>;
            policy: z.ZodOptional<z.ZodString>;
            quoteId: z.ZodOptional<z.ZodString>;
            expiresAt: z.ZodISODateTime;
        }, z.core.$strip>>;
        pause: z.ZodOptional<z.ZodLiteral<true>>;
        resume: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strip>;
    version: z.ZodLiteral<1>;
    buyer: z.ZodObject<{
        id: z.ZodString;
        account: z.ZodEnum<{
            person: "person";
            workspace: "workspace";
        }>;
        address: z.ZodOptional<z.ZodEmail>;
    }, z.core.$strip>;
    test: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strip>;
declare const end: z.ZodObject<{
    action: z.ZodLiteral<"end">;
    purchaseId: z.ZodUUID;
    operationId: z.ZodUUID;
    when: z.ZodEnum<{
        now: "now";
        period_end: "period_end";
    }>;
    version: z.ZodLiteral<1>;
    buyer: z.ZodObject<{
        id: z.ZodString;
        account: z.ZodEnum<{
            person: "person";
            workspace: "workspace";
        }>;
        address: z.ZodOptional<z.ZodEmail>;
    }, z.core.$strip>;
    test: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strip>;
export declare const requestSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    action: z.ZodLiteral<"price">;
    order: z.ZodRecord<z.ZodString, z.ZodJSONSchema>;
    delivery: z.ZodOptional<z.ZodObject<{
        address: z.ZodOptional<z.ZodObject<{
            name: z.ZodString;
            line1: z.ZodString;
            line2: z.ZodOptional<z.ZodString>;
            city: z.ZodString;
            state: z.ZodString;
            postalCode: z.ZodString;
            country: z.ZodLiteral<"US">;
        }, z.core.$strict>>;
        phone: z.ZodOptional<z.ZodString>;
        instructions: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    version: z.ZodLiteral<1>;
    buyer: z.ZodObject<{
        id: z.ZodString;
        account: z.ZodEnum<{
            person: "person";
            workspace: "workspace";
        }>;
        address: z.ZodOptional<z.ZodEmail>;
    }, z.core.$strip>;
    test: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"buy">;
    purchaseId: z.ZodUUID;
    order: z.ZodRecord<z.ZodString, z.ZodJSONSchema>;
    delivery: z.ZodOptional<z.ZodObject<{
        address: z.ZodOptional<z.ZodObject<{
            name: z.ZodString;
            line1: z.ZodString;
            line2: z.ZodOptional<z.ZodString>;
            city: z.ZodString;
            state: z.ZodString;
            postalCode: z.ZodString;
            country: z.ZodLiteral<"US">;
        }, z.core.$strict>>;
        phone: z.ZodOptional<z.ZodString>;
        instructions: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    terms: z.ZodObject<{
        title: z.ZodString;
        summary: z.ZodOptional<z.ZodString>;
        kind: z.ZodDefault<z.ZodEnum<{
            service: "service";
            work: "work";
            goods: "goods";
            resellable: "resellable";
        }>>;
        charge: z.ZodEnum<{
            period_start: "period_start";
            usage: "usage";
            delivery: "delivery";
        }>;
        currency: z.ZodLiteral<"USD">;
        maximum: z.ZodString;
        total: z.ZodOptional<z.ZodString>;
        lines: z.ZodOptional<z.ZodArray<z.ZodObject<{
            label: z.ZodString;
            amount: z.ZodString;
        }, z.core.$strip>>>;
        period: z.ZodOptional<z.ZodObject<{
            every: z.ZodEnum<{
                hour: "hour";
                day: "day";
                month: "month";
                year: "year";
            }>;
            count: z.ZodNumber;
        }, z.core.$strip>>;
        renews: z.ZodDefault<z.ZodBoolean>;
        dueAt: z.ZodOptional<z.ZodISODateTime>;
        problemHours: z.ZodOptional<z.ZodNumber>;
        policy: z.ZodOptional<z.ZodString>;
        quoteId: z.ZodOptional<z.ZodString>;
        expiresAt: z.ZodISODateTime;
    }, z.core.$strip>;
    limit: z.ZodString;
    paidUntil: z.ZodOptional<z.ZodISODateTime>;
    startBy: z.ZodISODateTime;
    version: z.ZodLiteral<1>;
    buyer: z.ZodObject<{
        id: z.ZodString;
        account: z.ZodEnum<{
            person: "person";
            workspace: "workspace";
        }>;
        address: z.ZodOptional<z.ZodEmail>;
    }, z.core.$strip>;
    test: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"check">;
    purchaseId: z.ZodUUID;
    version: z.ZodLiteral<1>;
    buyer: z.ZodObject<{
        id: z.ZodString;
        account: z.ZodEnum<{
            person: "person";
            workspace: "workspace";
        }>;
        address: z.ZodOptional<z.ZodEmail>;
    }, z.core.$strip>;
    test: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"update">;
    purchaseId: z.ZodUUID;
    operationId: z.ZodUUID;
    change: z.ZodObject<{
        limit: z.ZodOptional<z.ZodString>;
        paidUntil: z.ZodOptional<z.ZodISODateTime>;
        order: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
        terms: z.ZodOptional<z.ZodObject<{
            title: z.ZodString;
            summary: z.ZodOptional<z.ZodString>;
            kind: z.ZodDefault<z.ZodEnum<{
                service: "service";
                work: "work";
                goods: "goods";
                resellable: "resellable";
            }>>;
            charge: z.ZodEnum<{
                period_start: "period_start";
                usage: "usage";
                delivery: "delivery";
            }>;
            currency: z.ZodLiteral<"USD">;
            maximum: z.ZodString;
            total: z.ZodOptional<z.ZodString>;
            lines: z.ZodOptional<z.ZodArray<z.ZodObject<{
                label: z.ZodString;
                amount: z.ZodString;
            }, z.core.$strip>>>;
            period: z.ZodOptional<z.ZodObject<{
                every: z.ZodEnum<{
                    hour: "hour";
                    day: "day";
                    month: "month";
                    year: "year";
                }>;
                count: z.ZodNumber;
            }, z.core.$strip>>;
            renews: z.ZodDefault<z.ZodBoolean>;
            dueAt: z.ZodOptional<z.ZodISODateTime>;
            problemHours: z.ZodOptional<z.ZodNumber>;
            policy: z.ZodOptional<z.ZodString>;
            quoteId: z.ZodOptional<z.ZodString>;
            expiresAt: z.ZodISODateTime;
        }, z.core.$strip>>;
        pause: z.ZodOptional<z.ZodLiteral<true>>;
        resume: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strip>;
    version: z.ZodLiteral<1>;
    buyer: z.ZodObject<{
        id: z.ZodString;
        account: z.ZodEnum<{
            person: "person";
            workspace: "workspace";
        }>;
        address: z.ZodOptional<z.ZodEmail>;
    }, z.core.$strip>;
    test: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"end">;
    purchaseId: z.ZodUUID;
    operationId: z.ZodUUID;
    when: z.ZodEnum<{
        now: "now";
        period_end: "period_end";
    }>;
    version: z.ZodLiteral<1>;
    buyer: z.ZodObject<{
        id: z.ZodString;
        account: z.ZodEnum<{
            person: "person";
            workspace: "workspace";
        }>;
        address: z.ZodOptional<z.ZodEmail>;
    }, z.core.$strip>;
    test: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strip>], "action">;
export type SellerRequest = z.output<typeof requestSchema>;
export type PriceRequest = z.output<typeof price>;
export type BuyRequest = z.output<typeof buy>;
export type CheckRequest = z.output<typeof check>;
export type UpdateRequest = z.output<typeof update>;
export type EndRequest = z.output<typeof end>;
export declare const statuses: readonly ["pending", "active", "paused", "delivered", "ended", "cancelled", "failed"];
/** A purchase's full current state. A higher `report` replaces every earlier one. */
export declare const stateSchema: z.ZodObject<{
    report: z.ZodNumber;
    status: z.ZodEnum<{
        pending: "pending";
        active: "active";
        paused: "paused";
        delivered: "delivered";
        ended: "ended";
        cancelled: "cancelled";
        failed: "failed";
    }>;
    total: z.ZodString;
    currency: z.ZodLiteral<"USD">;
    orderId: z.ZodOptional<z.ZodString>;
    limit: z.ZodOptional<z.ZodString>;
    paidUntil: z.ZodOptional<z.ZodISODateTime>;
    items: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        type: z.ZodString;
        name: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    result: z.ZodOptional<z.ZodJSONSchema>;
    receiptUrl: z.ZodOptional<z.ZodURL>;
    message: z.ZodOptional<z.ZodString>;
    lines: z.ZodOptional<z.ZodArray<z.ZodObject<{
        label: z.ZodString;
        amount: z.ZodString;
    }, z.core.$strip>>>;
}, z.core.$strip>;
export type SellerState = z.output<typeof stateSchema>;
export declare const notFound: {
    readonly status: "not_found";
};
export declare const checkSchema: z.ZodUnion<readonly [z.ZodObject<{
    report: z.ZodNumber;
    status: z.ZodEnum<{
        pending: "pending";
        active: "active";
        paused: "paused";
        delivered: "delivered";
        ended: "ended";
        cancelled: "cancelled";
        failed: "failed";
    }>;
    total: z.ZodString;
    currency: z.ZodLiteral<"USD">;
    orderId: z.ZodOptional<z.ZodString>;
    limit: z.ZodOptional<z.ZodString>;
    paidUntil: z.ZodOptional<z.ZodISODateTime>;
    items: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        type: z.ZodString;
        name: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    result: z.ZodOptional<z.ZodJSONSchema>;
    receiptUrl: z.ZodOptional<z.ZodURL>;
    message: z.ZodOptional<z.ZodString>;
    lines: z.ZodOptional<z.ZodArray<z.ZodObject<{
        label: z.ZodString;
        amount: z.ZodString;
    }, z.core.$strip>>>;
}, z.core.$strip>, z.ZodObject<{
    status: z.ZodLiteral<"not_found">;
}, z.core.$strip>]>;
/** What you return. Optional fields with a default can be left out. */
export type TermsInput = z.input<typeof termsSchema>;
export type StateInput = z.input<typeof stateSchema>;
/** A seller message only says which purchase to check. */
export declare const messageSchema: z.ZodObject<{
    type: z.ZodLiteral<"purchase.updated">;
    purchaseId: z.ZodUUID;
}, z.core.$strip>;
export {};
