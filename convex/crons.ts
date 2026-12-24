import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.hourly("remove day-old demo boards", { minuteUTC: 17 }, internal.boards.sweepDemos);
export default crons;
