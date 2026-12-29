# Hackathon log

- **Project:** Given
- **Event:** Build Break
- **What it does:** A shared dose log for people who take turns caring for someone, where two taps at once record one dose.
- **Live app:** https://famous-swan-677.convex.site
- **Repo:** https://github.com/ctmakc/given
- **Frontend:** Convex static hosting
- **Convex deployment:** https://famous-swan-677.convex.cloud
- **Components:** @convex-dev/rate-limiter, @convex-dev/static-hosting
- **Partner stack:** convex, sentry
- **Convex features:** schema, indexes, queries, mutations, scheduled functions, crons, realtime queries
- **Auth:** none
- **AI models:** none
- **Started:** 2026-12-24T21:30:07Z
- **Last updated:** 2026-12-29T16:55:32Z

## Partner evidence

- **Convex:** schema, transactional dose logging, claims that expire on a schedule, demo cleanup cron, live shift handover, static hosting (`convex/schema.ts`, `convex/doses.ts`, `convex/shifts.ts`, `convex/crons.ts`, `convex/convex.config.ts`)
- **Sentry:** error reporting from the browser, with board links stripped before sending (`src/main.tsx`, `src/scrub.ts`, `src/App.tsx`)

## Log

### 2026-12-24 - ad5cc06
Built the dose log backend. One mutation gives a dose and refuses a second one, a claim holds a dose for two minutes, "only when needed" medicines follow the hours and daily maximum from the label. Convex features: schema, indexes, queries, mutations, scheduled functions, crons (`convex/`, `tests/doses.test.ts`).

### 2026-12-24 - 84b511d
Added the interface: a blister strip per medicine, a live log, a demo board with a same-instant tap button, and Sentry error reporting (`src/`).

### 2026-12-24 - e6ab38c
Deployed to Convex static hosting and checked the live app with two separate browsers: a claim and a logged dose appear on the other screen, simultaneous taps log one dose, and a browser error reaches Sentry without the board link. The refusal banner now stays on screen while scrolled (`src/styles.css`).

### 2026-12-29 - 322734b
Week 3. Added the shift handover: one person has the watch and every screen shows who. Taking over first opens a summary of what is waiting, what was given on the last watch and what comes next. Taking over is one mutation, so a repeated tap adds nothing to the log. Deployed and checked live with two separate browsers at 390 and 1440 px; 11 tests pass. Convex features: schema, indexes, queries, mutations (`convex/shifts.ts`, `convex/lib/handover.ts`, `src/Board.tsx`, `tests/doses.test.ts`).
