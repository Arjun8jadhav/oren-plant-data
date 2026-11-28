import { dashboardSummaryInput, dashboardSummaryOutput } from "@/lib/schemas/submission";
import { protectedProcedure, router } from "@/server/api/trpc";
import { getCompanyDashboard } from "@/server/services/dashboard";

export const dashboardRouter = router({
	summary: protectedProcedure
		.input(dashboardSummaryInput)
		.output(dashboardSummaryOutput)
		.query(({ ctx, input }) => getCompanyDashboard(ctx.db, ctx.user, input)),
});
