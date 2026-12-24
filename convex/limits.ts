import { RateLimiter, HOUR, MINUTE } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

export const limiter = new RateLimiter(components.rateLimiter, {
  newBoard: { kind: "token bucket", rate: 120, period: HOUR, capacity: 30 },
  write: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 30 },
});
