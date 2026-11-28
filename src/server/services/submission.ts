import { type Prisma, type PrismaClient, SubmissionStatus } from "@prisma/client";
import { TRPCError } from "@trpc/server";

import { type PreviousBaseline, computeSubmissionFlags, computeSubmissionTotals } from "@/lib/emissions";
import { ROLES, hasRole } from "@/lib/roles";
import type { SessionUser } from "@/lib/schemas/session";
import type {
	ReviewDecisionInput,
	SaveSubmissionInput,
	SubmissionDetailOutput,
	SubmissionFlag,
	SubmissionStatusValue,
	SubmissionSummaryOutput,
} from "@/lib/schemas/submission";
import type { Db } from "@/server/db";
import { recordChange } from "@/server/helpers/changeLog";
import { companyScope } from "@/server/helpers/scope";

const submissionPlantSelect = {
	id: true,
	code: true,
	name: true,
	town: true,
	state: true,
	type: true,
	cementCapacityTpa: true,
	dataOwners: { select: { id: true } },
} as const;

const submissionSummaryInclude = {
	plant: { select: submissionPlantSelect },
	submittedBy: { select: { id: true, name: true } },
	reviewedBy: { select: { id: true, name: true } },
	updatedBy: { select: { name: true } },
} satisfies Prisma.MonthlySubmissionInclude;

const submissionDetailInclude = {
	...submissionSummaryInclude,
	items: { orderBy: [{ scope: "asc" }, { factorKey: "asc" }] },
	events: {
		orderBy: { createdAt: "desc" },
		include: { actor: { select: { id: true, name: true } } },
	},
} satisfies Prisma.MonthlySubmissionInclude;

type SubmissionWithSummary = Prisma.MonthlySubmissionGetPayload<{ include: typeof submissionSummaryInclude }>;
type SubmissionWithDetail = Prisma.MonthlySubmissionGetPayload<{ include: typeof submissionDetailInclude }>;

function parseFlags(raw: Prisma.JsonValue): SubmissionFlag[] {
	return Array.isArray(raw) ? (raw as SubmissionFlag[]) : [];
}

function toSubmissionSummary(row: SubmissionWithSummary, user: SessionUser): SubmissionSummaryOutput {
	const isAssignedOwner = row.plant.dataOwners.some((owner) => owner.id === user.id);
	const canEdit =
		hasRole(user, ROLES.DATA_OWNER) &&
		isAssignedOwner &&
		(row.status === SubmissionStatus.DRAFT || row.status === SubmissionStatus.CHANGES_REQUESTED);
	const canReview =
		hasRole(user, ROLES.REVIEWER) &&
		row.status === SubmissionStatus.SUBMITTED &&
		!isAssignedOwner &&
		row.submittedById !== user.id;

	const { dataOwners: _, ...plantSummary } = row.plant;

	return {
		id: row.id,
		plantId: row.plantId,
		plant: plantSummary,
		year: row.year,
		month: row.month,
		status: row.status,
		version: row.version,
		scope1KgCo2: row.scope1KgCo2,
		scope2KgCo2: row.scope2KgCo2,
		totalKgCo2: row.totalKgCo2,
		clinkerTonnes: row.clinkerTonnes,
		flags: parseFlags(row.flags),
		ownerNote: row.ownerNote,
		submittedById: row.submittedById,
		submittedByName: row.submittedBy?.name ?? null,
		submittedAt: row.submittedAt,
		reviewedById: row.reviewedById,
		reviewedByName: row.reviewedBy?.name ?? null,
		reviewedAt: row.reviewedAt,
		reviewComment: row.reviewComment,
		approvedAt: row.approvedAt,
		updatedByName: row.updatedBy.name,
		updatedAt: row.updatedAt,
		isAssignedOwner,
		canEdit,
		canReview,
	};
}

function toSubmissionDetail(
	row: SubmissionWithDetail,
	user: SessionUser,
	previousApproved: SubmissionDetailOutput["previousApproved"],
): SubmissionDetailOutput {
	return {
		...toSubmissionSummary(row, user),
		items: row.items.map((item) => ({
			id: item.id,
			factorKey: item.factorKey as SubmissionDetailOutput["items"][number]["factorKey"],
			quantity: item.quantity,
			unit: item.unit,
			normalizedQuantity: item.normalizedQuantity,
			factorUnit: item.factorUnit,
			kgCo2PerUnit: item.kgCo2PerUnit,
			factorSource: item.factorSource,
			scope: item.scope,
			co2Kg: item.co2Kg,
			note: item.note,
		})),
		events: row.events.map((event) => ({
			id: event.id,
			action: event.action,
			comment: event.comment,
			actorId: event.actorId,
			actorName: event.actor.name,
			snapshot: event.snapshot,
			createdAt: event.createdAt,
		})),
		previousApproved,
	};
}

async function findPreviousBaseline(
	db: Db,
	plantId: string,
	year: number,
	month: number,
): Promise<(PreviousBaseline & { totalKgCo2: number; clinkerTonnes: number | null }) | null> {
	const prior = await db.monthlySubmission.findFirst({
		where: {
			plantId,
			status: { in: [SubmissionStatus.APPROVED, SubmissionStatus.SUBMITTED] },
			OR: [{ year: { lt: year } }, { year, month: { lt: month } }],
		},
		orderBy: [{ year: "desc" }, { month: "desc" }],
		select: {
			year: true,
			month: true,
			scope1KgCo2: true,
			scope2KgCo2: true,
			totalKgCo2: true,
			clinkerTonnes: true,
			items: { select: { factorKey: true, normalizedQuantity: true } },
		},
	});
	return prior;
}

export type SubmissionListFilters = {
	plantId?: string;
	year?: number;
	month?: number;
	status?: SubmissionStatusValue;
};

export async function listSubmissions(
	db: Db,
	user: SessionUser,
	filters: SubmissionListFilters = {},
): Promise<SubmissionSummaryOutput[]> {
	const rows = await db.monthlySubmission.findMany({
		where: companyScope(user, {
			...(filters.plantId ? { plantId: filters.plantId } : {}),
			...(filters.year ? { year: filters.year } : {}),
			...(filters.month ? { month: filters.month } : {}),
			...(filters.status ? { status: filters.status } : {}),
		}),
		include: submissionSummaryInclude,
		orderBy: [{ year: "desc" }, { month: "desc" }, { plant: { code: "asc" } }],
	});
	return rows.map((row) => toSubmissionSummary(row, user));
}

export async function getSubmissionById(db: Db, user: SessionUser, id: string): Promise<SubmissionDetailOutput | null> {
	const row = await db.monthlySubmission.findFirst({
		where: companyScope(user, { id }),
		include: submissionDetailInclude,
	});
	if (!row) {
		return null;
	}
	const prev = await findPreviousApproved(db, row.plantId, row.year, row.month);
	return toSubmissionDetail(row, user, prev);
}

export async function getSubmissionByPlantMonth(
	db: Db,
	user: SessionUser,
	params: { plantId: string; year: number; month: number },
): Promise<SubmissionDetailOutput | null> {
	const row = await db.monthlySubmission.findFirst({
		where: companyScope(user, { plantId: params.plantId, year: params.year, month: params.month }),
		include: submissionDetailInclude,
	});
	if (!row) {
		return null;
	}
	const prev = await findPreviousApproved(db, row.plantId, row.year, row.month);
	return toSubmissionDetail(row, user, prev);
}

async function findPreviousApproved(db: Db, plantId: string, year: number, month: number) {
	return db.monthlySubmission.findFirst({
		where: {
			plantId,
			status: SubmissionStatus.APPROVED,
			OR: [{ year: { lt: year } }, { year, month: { lt: month } }],
		},
		orderBy: [{ year: "desc" }, { month: "desc" }],
		select: {
			year: true,
			month: true,
			scope1KgCo2: true,
			scope2KgCo2: true,
			totalKgCo2: true,
			clinkerTonnes: true,
		},
	});
}

const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;

async function upsertSubmissionItemsAndHeader(
	tx: Prisma.TransactionClient,
	user: SessionUser,
	input: SaveSubmissionInput,
	mode: "DRAFT" | "SUBMIT",
): Promise<SubmissionDetailOutput> {
	const [plant, existing, previousBaseline, prevApproved] = await Promise.all([
		tx.plant.findFirst({
			where: companyScope(user, { id: input.plantId }),
			select: submissionPlantSelect,
		}),
		tx.monthlySubmission.findUnique({
			where: { plantId_year_month: { plantId: input.plantId, year: input.year, month: input.month } },
			select: { id: true, status: true, version: true },
		}),
		findPreviousBaseline(tx, input.plantId, input.year, input.month),
		findPreviousApproved(tx, input.plantId, input.year, input.month),
	]);

	if (!plant) {
		throw new TRPCError({ code: "NOT_FOUND", message: "We could not find this plant." });
	}
	const isOwner = plant.dataOwners.some((owner) => owner.id === user.id);
	if (!hasRole(user, ROLES.DATA_OWNER) || !isOwner) {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Only an assigned data owner for this plant can enter or submit its monthly data.",
		});
	}

	if (existing && (existing.status === SubmissionStatus.SUBMITTED || existing.status === SubmissionStatus.APPROVED)) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "This month has already been submitted or approved and is locked.",
		});
	}

	let totals: ReturnType<typeof computeSubmissionTotals>;
	try {
		totals = computeSubmissionTotals(input.items, plant.type);
	} catch (error) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: error instanceof Error ? error.message : "Invalid emission items.",
		});
	}

	if (mode === "SUBMIT" && !totals.items.some((item) => item.quantity > 0)) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "Enter at least one fuel, electricity, or clinker quantity before submitting.",
		});
	}

	const isResubmit = mode === "SUBMIT" && existing?.status === SubmissionStatus.CHANGES_REQUESTED;
	const nextVersion = isResubmit ? (existing?.version ?? 1) + 1 : (existing?.version ?? 1);
	const flags = computeSubmissionFlags({
		plantType: plant.type,
		cementCapacityTpa: plant.cementCapacityTpa,
		version: nextVersion,
		totals,
		previous: previousBaseline,
	});

	const now = new Date();
	const nextStatus: SubmissionStatus =
		mode === "SUBMIT"
			? SubmissionStatus.SUBMITTED
			: existing?.status === SubmissionStatus.CHANGES_REQUESTED
				? SubmissionStatus.CHANGES_REQUESTED
				: SubmissionStatus.DRAFT;

	const ownerNote = input.ownerNote?.trim() ? input.ownerNote.trim() : null;
	const action = mode === "SUBMIT" ? (isResubmit ? "RESUBMITTED" : "SUBMITTED") : existing ? "SAVED" : "CREATED";
	const itemRows = totals.items.map((item) => ({
		factorKey: item.factorKey,
		quantity: item.quantity,
		unit: item.unit,
		normalizedQuantity: item.normalizedQuantity,
		factorUnit: item.factorUnit,
		kgCo2PerUnit: item.kgCo2PerUnit,
		factorSource: item.factorSource,
		scope: item.scope,
		co2Kg: item.co2Kg,
		note: item.note,
	}));
	const eventData = {
		companyId: user.companyId,
		actorId: user.id,
		action,
		comment: ownerNote,
		snapshot: {
			status: nextStatus,
			version: nextVersion,
			scope1KgCo2: totals.scope1KgCo2,
			scope2KgCo2: totals.scope2KgCo2,
			totalKgCo2: totals.totalKgCo2,
			items: totals.items,
			flags,
		} as unknown as Prisma.InputJsonValue,
	};

	const sharedFields = {
		status: nextStatus,
		version: nextVersion,
		scope1KgCo2: totals.scope1KgCo2,
		scope2KgCo2: totals.scope2KgCo2,
		totalKgCo2: totals.totalKgCo2,
		clinkerTonnes: totals.clinkerTonnes,
		flags: flags as unknown as Prisma.InputJsonValue,
		ownerNote,
		updatedById: user.id,
		...(mode === "SUBMIT"
			? {
					submittedById: user.id,
					submittedAt: now,
					reviewedById: null,
					reviewedAt: null,
					reviewComment: null,
					approvedAt: null,
				}
			: {}),
	};

	const updated = existing
		? await tx.monthlySubmission.update({
				where: { id: existing.id },
				data: {
					...sharedFields,
					items: { deleteMany: {}, createMany: { data: itemRows } },
					events: { create: eventData },
				},
				include: submissionDetailInclude,
			})
		: await tx.monthlySubmission.create({
				data: {
					companyId: user.companyId,
					plantId: plant.id,
					year: input.year,
					month: input.month,
					...sharedFields,
					items: itemRows.length > 0 ? { createMany: { data: itemRows } } : undefined,
					events: { create: eventData },
				},
				include: submissionDetailInclude,
			});

	await recordChange(tx, user, {
		entityType: "submission",
		entityId: updated.id,
		action: action.toLowerCase(),
		changes: {
			status: { from: existing?.status ?? null, to: nextStatus },
			totalKgCo2: { from: null, to: Math.round(totals.totalKgCo2) },
		},
	});

	return toSubmissionDetail(updated, user, prevApproved);
}

export function saveSubmissionDraft(
	db: PrismaClient,
	user: SessionUser,
	input: SaveSubmissionInput,
): Promise<SubmissionDetailOutput> {
	return db.$transaction((tx) => upsertSubmissionItemsAndHeader(tx, user, input, "DRAFT"), TX_OPTIONS);
}

export function submitMonthlySubmission(
	db: PrismaClient,
	user: SessionUser,
	input: SaveSubmissionInput,
): Promise<SubmissionDetailOutput> {
	return db.$transaction((tx) => upsertSubmissionItemsAndHeader(tx, user, input, "SUBMIT"), TX_OPTIONS);
}

export async function reviewMonthlySubmission(
	db: PrismaClient,
	user: SessionUser,
	input: ReviewDecisionInput,
): Promise<SubmissionDetailOutput | null> {
	if (!hasRole(user, ROLES.REVIEWER)) {
		throw new TRPCError({ code: "FORBIDDEN", message: "Only a Reviewer can approve or return a submission." });
	}

	return db.$transaction(async (tx) => {
		const existing = await tx.monthlySubmission.findFirst({
			where: companyScope(user, { id: input.submissionId }),
			include: {
				plant: { select: { id: true, dataOwners: { select: { id: true } } } },
				items: true,
			},
		});
		if (!existing) {
			return null;
		}
		if (existing.status !== SubmissionStatus.SUBMITTED) {
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "Only submissions awaiting review can be approved or sent back.",
			});
		}

		const isOwner = existing.plant.dataOwners.some((owner) => owner.id === user.id);
		if (isOwner || existing.submittedById === user.id) {
			throw new TRPCError({
				code: "FORBIDDEN",
				message: "You cannot review a submission for your own plant or one that you submitted.",
			});
		}

		const now = new Date();
		const isApprove = input.decision === "APPROVE";
		const nextStatus = isApprove ? SubmissionStatus.APPROVED : SubmissionStatus.CHANGES_REQUESTED;
		const comment = input.comment?.trim() ? input.comment.trim() : null;
		const action = isApprove ? "APPROVED" : "RETURNED";

		const [updated, prevApproved] = await Promise.all([
			tx.monthlySubmission.update({
				where: { id: existing.id },
				data: {
					status: nextStatus,
					reviewedById: user.id,
					reviewedAt: now,
					reviewComment: comment,
					approvedAt: isApprove ? now : null,
					updatedById: user.id,
					events: {
						create: {
							companyId: user.companyId,
							actorId: user.id,
							action,
							comment,
							snapshot: {
								status: nextStatus,
								version: existing.version,
								scope1KgCo2: existing.scope1KgCo2,
								scope2KgCo2: existing.scope2KgCo2,
								totalKgCo2: existing.totalKgCo2,
								items: existing.items,
							} as unknown as Prisma.InputJsonValue,
						},
					},
				},
				include: submissionDetailInclude,
			}),
			findPreviousApproved(tx, existing.plantId, existing.year, existing.month),
			recordChange(tx, user, {
				entityType: "submission",
				entityId: existing.id,
				action: action.toLowerCase(),
				changes: {
					status: { from: existing.status, to: nextStatus },
					...(comment ? { reviewComment: { from: existing.reviewComment, to: comment } } : {}),
				},
			}),
		]);

		return toSubmissionDetail(updated, user, prevApproved);
	}, TX_OPTIONS);
}
