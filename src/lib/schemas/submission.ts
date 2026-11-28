import { z } from "zod";

import { EMISSION_FACTORS, type EmissionFactorKey } from "@/lib/factors";
import { PLANT_TYPES } from "@/lib/schemas/plant";

export const SUBMISSION_STATUSES = ["DRAFT", "SUBMITTED", "CHANGES_REQUESTED", "APPROVED"] as const;
export type SubmissionStatusValue = (typeof SUBMISSION_STATUSES)[number];

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatusValue, string> = {
	DRAFT: "Draft",
	SUBMITTED: "Awaiting review",
	CHANGES_REQUESTED: "Changes requested",
	APPROVED: "Approved",
};

export const FACTOR_KEYS = EMISSION_FACTORS.map((f) => f.key) as [EmissionFactorKey, ...EmissionFactorKey[]];

export const QUARTERS = ["ALL", "Q1", "Q2", "Q3", "Q4"] as const;
export type QuarterValue = (typeof QUARTERS)[number];

export const submissionFlagSchema = z.object({
	code: z.string(),
	severity: z.enum(["warning", "info"]),
	message: z.string(),
	factorKey: z.string().optional(),
});
export type SubmissionFlag = z.infer<typeof submissionFlagSchema>;

export const submissionItemInput = z.object({
	factorKey: z.enum(FACTOR_KEYS),
	quantity: z
		.number({ invalid_type_error: "Enter a number." })
		.nonnegative("Quantity cannot be negative.")
		.max(1_000_000_000, "Value is too large."),
	unit: z.string().trim().min(1, "Select a unit."),
	note: z.string().trim().max(240).optional().nullable(),
});
export type SubmissionItemInput = z.infer<typeof submissionItemInput>;

export const saveSubmissionInput = z.object({
	plantId: z.string().min(1),
	year: z.number().int().min(2020).max(2100),
	month: z.number().int().min(1).max(12),
	ownerNote: z.string().trim().max(500).optional().nullable(),
	items: z.array(submissionItemInput),
});
export type SaveSubmissionInput = z.infer<typeof saveSubmissionInput>;

export const submissionByPlantMonthInput = z.object({
	plantId: z.string().min(1),
	year: z.number().int().min(2020).max(2100),
	month: z.number().int().min(1).max(12),
});

export const submissionByIdInput = z.object({
	id: z.string().min(1),
});

export const listPlantSubmissionsInput = z.object({
	plantId: z.string().min(1).optional(),
	year: z.number().int().min(2020).max(2100).optional(),
	month: z.number().int().min(1).max(12).optional(),
	status: z.enum(SUBMISSION_STATUSES).optional(),
});

export const reviewDecisionInput = z
	.object({
		submissionId: z.string().min(1),
		decision: z.enum(["APPROVE", "RETURN"]),
		comment: z.string().trim().max(1000).optional(),
	})
	.superRefine((val, ctx) => {
		if (val.decision === "RETURN" && (!val.comment || val.comment.trim().length < 3)) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ["comment"],
				message: "Add a short comment explaining what needs to be checked or corrected.",
			});
		}
	});
export type ReviewDecisionInput = z.infer<typeof reviewDecisionInput>;

export const dashboardSummaryInput = z.object({
	year: z.number().int().min(2020).max(2100),
	quarter: z.enum(QUARTERS).default("ALL"),
});

// Outputs

export const submissionItemOutput = z.object({
	id: z.string(),
	factorKey: z.enum(FACTOR_KEYS),
	quantity: z.number(),
	unit: z.string(),
	normalizedQuantity: z.number(),
	factorUnit: z.string(),
	kgCo2PerUnit: z.number(),
	factorSource: z.string(),
	scope: z.number().int(),
	co2Kg: z.number(),
	note: z.string().nullable(),
});
export type SubmissionItemOutput = z.infer<typeof submissionItemOutput>;

export const submissionEventOutput = z.object({
	id: z.string(),
	action: z.string(),
	comment: z.string().nullable(),
	actorId: z.string(),
	actorName: z.string(),
	snapshot: z.unknown().nullable(),
	createdAt: z.date(),
});
export type SubmissionEventOutput = z.infer<typeof submissionEventOutput>;

export const submissionPlantSummary = z.object({
	id: z.string(),
	code: z.string(),
	name: z.string(),
	town: z.string(),
	state: z.string(),
	type: z.enum(PLANT_TYPES),
	cementCapacityTpa: z.number().int(),
});

export const submissionSummaryOutput = z.object({
	id: z.string(),
	plantId: z.string(),
	plant: submissionPlantSummary,
	year: z.number().int(),
	month: z.number().int(),
	status: z.enum(SUBMISSION_STATUSES),
	version: z.number().int(),
	scope1KgCo2: z.number(),
	scope2KgCo2: z.number(),
	totalKgCo2: z.number(),
	clinkerTonnes: z.number().nullable(),
	flags: z.array(submissionFlagSchema),
	ownerNote: z.string().nullable(),
	submittedById: z.string().nullable(),
	submittedByName: z.string().nullable(),
	submittedAt: z.date().nullable(),
	reviewedById: z.string().nullable(),
	reviewedByName: z.string().nullable(),
	reviewedAt: z.date().nullable(),
	reviewComment: z.string().nullable(),
	approvedAt: z.date().nullable(),
	updatedByName: z.string(),
	updatedAt: z.date(),
	isAssignedOwner: z.boolean(),
	canEdit: z.boolean(),
	canReview: z.boolean(),
});
export type SubmissionSummaryOutput = z.infer<typeof submissionSummaryOutput>;

export const submissionDetailOutput = submissionSummaryOutput.extend({
	items: z.array(submissionItemOutput),
	events: z.array(submissionEventOutput),
	previousApproved: z
		.object({
			year: z.number().int(),
			month: z.number().int(),
			scope1KgCo2: z.number(),
			scope2KgCo2: z.number(),
			totalKgCo2: z.number(),
			clinkerTonnes: z.number().nullable(),
		})
		.nullable(),
});
export type SubmissionDetailOutput = z.infer<typeof submissionDetailOutput>;

export const dashboardCellOutput = z.object({
	month: z.number().int(),
	submissionId: z.string().nullable(),
	status: z.enum(SUBMISSION_STATUSES).nullable(),
	approvedScope1KgCo2: z.number(),
	approvedScope2KgCo2: z.number(),
	approvedTotalKgCo2: z.number(),
	flagCount: z.number().int(),
	submittedAt: z.date().nullable(),
	approvedAt: z.date().nullable(),
	reviewedByName: z.string().nullable(),
});

export const dashboardPlantRowOutput = z.object({
	plant: submissionPlantSummary,
	approvedScope1KgCo2: z.number(),
	approvedScope2KgCo2: z.number(),
	approvedTotalKgCo2: z.number(),
	approvedMonthsCount: z.number().int(),
	pendingReviewCount: z.number().int(),
	changesRequestedCount: z.number().int(),
	draftCount: z.number().int(),
	months: z.array(dashboardCellOutput),
});

export const dashboardSummaryOutput = z.object({
	year: z.number().int(),
	quarter: z.enum(QUARTERS),
	monthsIncluded: z.array(z.number().int()),
	companyTotals: z.object({
		approvedScope1KgCo2: z.number(),
		approvedScope2KgCo2: z.number(),
		approvedTotalKgCo2: z.number(),
		approvedSubmissionsCount: z.number().int(),
		expectedSubmissionsCount: z.number().int(),
		awaitingReviewCount: z.number().int(),
		changesRequestedCount: z.number().int(),
		draftCount: z.number().int(),
		missingCount: z.number().int(),
	}),
	plants: z.array(dashboardPlantRowOutput),
});
export type DashboardSummaryOutput = z.infer<typeof dashboardSummaryOutput>;
