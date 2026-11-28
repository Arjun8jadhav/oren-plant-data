import { TRPCError } from "@trpc/server";

import {
	listPlantSubmissionsInput,
	reviewDecisionInput,
	saveSubmissionInput,
	submissionByIdInput,
	submissionByPlantMonthInput,
	submissionDetailOutput,
	submissionSummaryOutput,
} from "@/lib/schemas/submission";
import { protectedProcedure, router } from "@/server/api/trpc";
import {
	getSubmissionById,
	getSubmissionByPlantMonth,
	listSubmissions,
	reviewMonthlySubmission,
	saveSubmissionDraft,
	submitMonthlySubmission,
} from "@/server/services/submission";

const notFound = () => new TRPCError({ code: "NOT_FOUND", message: "We could not find this monthly submission." });

export const submissionRouter = router({
	list: protectedProcedure
		.input(listPlantSubmissionsInput.optional())
		.output(submissionSummaryOutput.array())
		.query(({ ctx, input }) => listSubmissions(ctx.db, ctx.user, input ?? {})),

	byId: protectedProcedure
		.input(submissionByIdInput)
		.output(submissionDetailOutput)
		.query(async ({ ctx, input }) => {
			const sub = await getSubmissionById(ctx.db, ctx.user, input.id);
			if (!sub) {
				throw notFound();
			}
			return sub;
		}),

	byPlantMonth: protectedProcedure
		.input(submissionByPlantMonthInput)
		.output(submissionDetailOutput.nullable())
		.query(({ ctx, input }) => getSubmissionByPlantMonth(ctx.db, ctx.user, input)),

	saveDraft: protectedProcedure
		.input(saveSubmissionInput)
		.output(submissionDetailOutput)
		.mutation(({ ctx, input }) => saveSubmissionDraft(ctx.db, ctx.user, input)),

	submit: protectedProcedure
		.input(saveSubmissionInput)
		.output(submissionDetailOutput)
		.mutation(({ ctx, input }) => submitMonthlySubmission(ctx.db, ctx.user, input)),

	review: protectedProcedure
		.input(reviewDecisionInput)
		.output(submissionDetailOutput)
		.mutation(async ({ ctx, input }) => {
			const sub = await reviewMonthlySubmission(ctx.db, ctx.user, input);
			if (!sub) {
				throw notFound();
			}
			return sub;
		}),
});
