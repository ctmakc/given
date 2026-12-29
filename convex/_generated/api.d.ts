/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as boards from "../boards.js";
import type * as crons from "../crons.js";
import type * as doses from "../doses.js";
import type * as helpers from "../helpers.js";
import type * as lib_handover from "../lib/handover.js";
import type * as lib_rules from "../lib/rules.js";
import type * as limits from "../limits.js";
import type * as meds from "../meds.js";
import type * as shifts from "../shifts.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  boards: typeof boards;
  crons: typeof crons;
  doses: typeof doses;
  helpers: typeof helpers;
  "lib/handover": typeof lib_handover;
  "lib/rules": typeof lib_rules;
  limits: typeof limits;
  meds: typeof meds;
  shifts: typeof shifts;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
};
