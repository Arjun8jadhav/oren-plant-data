import { type Prisma, SubmissionStatus } from "@prisma/client";

import { getMonthsForQuarter } from "@/lib/emissions";
import type { SessionUser } from "@/lib/schemas/session";
import type { DashboardSummaryOutput, QuarterValue } from "@/lib/schemas/submission";
import type { Db } from "@/server/db";
import { companyScope } from "@/server/helpers/scope";

function countFlags(raw: Prisma.JsonValue): number {
	return Array.isArray(raw) ? raw.length : 0;
}

/**
 * Company-wide reporting status and approved CO2 totals (Scope 1 and Scope 2 separate).
 * Unapproved months (DRAFT, SUBMITTED, CHANGES_REQUESTED) are NEVER included in approved CO2 totals.
 */
export async function getCompanyDashboard(
	db: Db,
	user: SessionUser,
	params: { year: number; quarter: QuarterValue },
): Promise<DashboardSummaryOutput> {
	const monthsIncluded = getMonthsForQuarter(params.quarter);

	const [plants, submissions] = await Promise.all([
		db.plant.findMany({
			where: companyScope(user),
			orderBy: [{ code: "asc" }, { createdAt: "asc" }],
			select: {
				id: true,
				code: true,
				name: true,
				town: true,
				state: true,
				type: true,
				cementCapacityTpa: true,
			},
		}),
		db.monthlySubmission.findMany({
			where: companyScope(user, {
				year: params.year,
				month: { in: monthsIncluded },
			}),
			select: {
				id: true,
				plantId: true,
				month: true,
				status: true,
				scope1KgCo2: true,
				scope2KgCo2: true,
				totalKgCo2: true,
				flags: true,
				submittedAt: true,
				approvedAt: true,
				reviewedBy: { select: { name: true } },
			},
		}),
	]);

	const byPlantMonth = new Map<string, (typeof submissions)[number]>();
	for (const sub of submissions) {
		byPlantMonth.set(`${sub.plantId}:${sub.month}`, sub);
	}

	let companyScope1 = 0;
	let companyScope2 = 0;
	let companyTotal = 0;
	let approvedSubmissionsCount = 0;
	let awaitingReviewCount = 0;
	let changesRequestedCount = 0;
	let draftCount = 0;
	let missingCount = 0;

	const plantRows = plants.map((plant) => {
		let approvedScope1 = 0;
		let approvedScope2 = 0;
		let approvedTotal = 0;
		let approvedMonthsCount = 0;
		let pendingReviewCount = 0;
		let plantChangesRequestedCount = 0;
		let plantDraftCount = 0;

		const months = monthsIncluded.map((month) => {
			const sub = byPlantMonth.get(`${plant.id}:${month}`);
			if (!sub) {
				missingCount++;
				return {
					month,
					submissionId: null,
					status: null,
					approvedScope1KgCo2: 0,
					approvedScope2KgCo2: 0,
					approvedTotalKgCo2: 0,
					flagCount: 0,
					submittedAt: null,
					approvedAt: null,
					reviewedByName: null,
				};
			}

			const isApproved = sub.status === SubmissionStatus.APPROVED;
			if (isApproved) {
				approvedScope1 += sub.scope1KgCo2;
				approvedScope2 += sub.scope2KgCo2;
				approvedTotal += sub.totalKgCo2;
				approvedMonthsCount++;
				approvedSubmissionsCount++;
			} else if (sub.status === SubmissionStatus.SUBMITTED) {
				pendingReviewCount++;
				awaitingReviewCount++;
			} else if (sub.status === SubmissionStatus.CHANGES_REQUESTED) {
				plantChangesRequestedCount++;
				changesRequestedCount++;
			} else if (sub.status === SubmissionStatus.DRAFT) {
				plantDraftCount++;
				draftCount++;
			}

			return {
				month,
				submissionId: sub.id,
				status: sub.status,
				approvedScope1KgCo2: isApproved ? sub.scope1KgCo2 : 0,
				approvedScope2KgCo2: isApproved ? sub.scope2KgCo2 : 0,
				approvedTotalKgCo2: isApproved ? sub.totalKgCo2 : 0,
				flagCount: countFlags(sub.flags),
				submittedAt: sub.submittedAt,
				approvedAt: sub.approvedAt,
				reviewedByName: sub.reviewedBy?.name ?? null,
			};
		});

		companyScope1 += approvedScope1;
		companyScope2 += approvedScope2;
		companyTotal += approvedTotal;

		return {
			plant,
			approvedScope1KgCo2: approvedScope1,
			approvedScope2KgCo2: approvedScope2,
			approvedTotalKgCo2: approvedTotal,
			approvedMonthsCount,
			pendingReviewCount,
			changesRequestedCount: plantChangesRequestedCount,
			draftCount: plantDraftCount,
			months,
		};
	});

	return {
		year: params.year,
		quarter: params.quarter,
		monthsIncluded,
		companyTotals: {
			approvedScope1KgCo2: companyScope1,
			approvedScope2KgCo2: companyScope2,
			approvedTotalKgCo2: companyTotal,
			approvedSubmissionsCount,
			expectedSubmissionsCount: plants.length * monthsIncluded.length,
			awaitingReviewCount,
			changesRequestedCount,
			draftCount,
			missingCount,
		},
		plants: plantRows,
	};
}
