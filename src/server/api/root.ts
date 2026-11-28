import { dashboardRouter } from "@/server/api/routers/dashboard";
import { plantRouter } from "@/server/api/routers/plant";
import { sessionRouter } from "@/server/api/routers/session";
import { submissionRouter } from "@/server/api/routers/submission";
import { router } from "@/server/api/trpc";

export const appRouter = router({
	session: sessionRouter,
	plant: plantRouter,
	submission: submissionRouter,
	dashboard: dashboardRouter,
});

export type AppRouter = typeof appRouter;
