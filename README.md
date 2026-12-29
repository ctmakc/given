# Given

**Did anyone give Mum her 8 o'clock pill?** Given is a shared dose log for people who take turns looking after someone.

Live: https://famous-swan-677.convex.site (press "Try the demo board", then open the same address on a second screen)

Video, 45 seconds, two phones on one board: https://youtu.be/xkCl4NPWVxI (also in [docs/given-demo.mp4](docs/given-demo.mp4))

## Why it has to be realtime

The risk is in the seconds between "I'll do it" and writing it down. Two people who each believe the other has not done it will give a second dose.

- `doses.give` is one Convex mutation. Mutations are serializable transactions, so of two taps sent together exactly one is logged and the other is told who got there first. The demo board has a button that does this.
- Tapping a dose claims it: every other phone shows "Olena is on it" at once. A scheduled function releases the claim after two minutes.
- "Only when needed" medicines keep the hours between doses and the 24 h maximum copied from the label, checked on the server with the server's clock.
- One person has the watch, and every screen shows who. Taking over opens the handover first: what is waiting, what was given on the last watch, what comes next (`convex/shifts.ts`, `convex/lib/handover.ts`).
- The log shows what was given, what was refused and what was undone.

## Stack

- **Convex**: schema, queries, mutations, scheduled functions, a cron that removes day-old demo boards, `@convex-dev/rate-limiter`, and `@convex-dev/static-hosting` for the frontend.
- **Sentry** (`@sentry/react`): error reporting from the phone. Board links are stripped from every event first (`src/scrub.ts`).
- React, Vite, TypeScript.

## Run it

```sh
npm install
npx convex dev
echo "VITE_SENTRY_DSN=<your dsn>" > .env.production.local   # optional
npm run dev
npm test
```

## Limits, stated plainly

There are no accounts: whoever has the link can read and write the board, like a house key. Given records what people tell it; it cannot know that a tablet was swallowed, and it gives no medical advice. Today's strip resets at local midnight of the board's time zone.

The hero photo is AI-generated. Built with AI coding assistance. MIT licence.
