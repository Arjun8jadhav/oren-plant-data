import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ROLES } from "@/lib/roles";
import { prisma } from "@/server/db";

import { callerFor, createTestCompany, createTestPlant, createTestUser, deleteTestCompany } from "./helpers";

type Fixture = Awaited<ReturnType<typeof setUp>>;

async function setUp() {
	const company = await createTestCompany();
	const otherCompany = await createTestCompany();

	const [head, owner1, reviewer, dualOwnerReviewer, outsider] = await Promise.all([
		createTestUser(company.id, [ROLES.SUSTAINABILITY_HEAD], "Meera"),
		createTestUser(company.id, [ROLES.DATA_OWNER], "Ravi"),
		createTestUser(company.id, [ROLES.REVIEWER], "Vikram"),
		createTestUser(company.id, [ROLES.REVIEWER, ROLES.DATA_OWNER], "Priya"),
		createTestUser(otherCompany.id, [ROLES.SUSTAINABILITY_HEAD, ROLES.REVIEWER], "Outsider"),
	]);

	const plant1 = await createTestPlant(company.id, { code: "P01", name: "Plant 1", cementCapacityTpa: 2_400_000 });
	const plant2 = await createTestPlant(company.id, {
		code: "P02",
		name: "Plant 2",
		type: "GRINDING_UNIT",
		cementCapacityTpa: 1_200_000,
	});

	await prisma.plant.update({ where: { id: plant1.id }, data: { dataOwners: { connect: { id: owner1.id } } } });
	await prisma.plant.update({
		where: { id: plant2.id },
		data: { dataOwners: { connect: { id: dualOwnerReviewer.id } } },
	});

	return { company, otherCompany, head, owner1, reviewer, dualOwnerReviewer, outsider, plant1, plant2 };
}

let fx: Fixture;

beforeAll(async () => {
	fx = await setUp();
});

afterAll(async () => {
	await deleteTestCompany(fx.company.id);
	await deleteTestCompany(fx.otherCompany.id);
});

describe("monthly submission lifecycle", () => {
	it("allows draft -> submit -> return with comment -> resubmit -> approve, keeping Meera totals approved-only", async () => {
		const ownerCaller = callerFor(fx.owner1);
		const reviewerCaller = callerFor(fx.reviewer);
		const headCaller = callerFor(fx.head);

		// 1. Save draft
		const draft = await ownerCaller.submission.saveDraft({
			plantId: fx.plant1.id,
			year: 2026,
			month: 10,
			ownerNote: "Initial draft",
			items: [
				{ factorKey: "coal", quantity: 10_000, unit: "t" },
				{ factorKey: "grid_power", quantity: 5_000, unit: "MWh" },
				{ factorKey: "clinker", quantity: 120_000, unit: "t" },
			],
		});
		expect(draft.status).toBe("DRAFT");
		expect(draft.canEdit).toBe(true);

		// Draft must NOT count in Meera's approved figures
		const dashWhileDraft = await headCaller.dashboard.summary({ year: 2026, quarter: "Q4" });
		expect(dashWhileDraft.companyTotals.approvedTotalKgCo2).toBe(0);
		expect(dashWhileDraft.companyTotals.draftCount).toBe(1);

		// 2. Submit
		const submitted = await ownerCaller.submission.submit({
			plantId: fx.plant1.id,
			year: 2026,
			month: 10,
			ownerNote: "Ready for review",
			items: [
				{ factorKey: "coal", quantity: 10_000, unit: "t" },
				{ factorKey: "grid_power", quantity: 5_000, unit: "MWh" },
				{ factorKey: "clinker", quantity: 120_000, unit: "t" },
			],
		});
		expect(submitted.status).toBe("SUBMITTED");
		expect(submitted.canEdit).toBe(false);

		// Owner cannot edit while awaiting review
		await expect(
			ownerCaller.submission.saveDraft({
				plantId: fx.plant1.id,
				year: 2026,
				month: 10,
				items: [{ factorKey: "coal", quantity: 9_000, unit: "t" }],
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });

		// Submitted must STILL NOT count in Meera's approved figures
		const dashWhileSubmitted = await headCaller.dashboard.summary({ year: 2026, quarter: "Q4" });
		expect(dashWhileSubmitted.companyTotals.approvedTotalKgCo2).toBe(0);
		expect(dashWhileSubmitted.companyTotals.awaitingReviewCount).toBe(1);

		// 3. Reviewer cannot return without comment
		await expect(
			reviewerCaller.submission.review({
				submissionId: submitted.id,
				decision: "RETURN",
				comment: "",
			}),
		).rejects.toThrow();

		// Reviewer returns with comment
		const returned = await reviewerCaller.submission.review({
			submissionId: submitted.id,
			decision: "RETURN",
			comment: "Please re-check coal tonnage from weighbridge.",
		});
		expect(returned.status).toBe("CHANGES_REQUESTED");
		expect(returned.reviewComment).toBe("Please re-check coal tonnage from weighbridge.");

		// 4. Owner fixes and resubmits
		const resubmitted = await ownerCaller.submission.submit({
			plantId: fx.plant1.id,
			year: 2026,
			month: 10,
			ownerNote: "Corrected to 9,800 t per weighbridge log",
			items: [
				{ factorKey: "coal", quantity: 9_800, unit: "t" },
				{ factorKey: "grid_power", quantity: 5_000, unit: "MWh" },
				{ factorKey: "clinker", quantity: 120_000, unit: "t" },
			],
		});
		expect(resubmitted.status).toBe("SUBMITTED");
		expect(resubmitted.version).toBe(2);
		expect(resubmitted.flags.some((f) => f.code === "RESUBMITTED")).toBe(true);

		// 5. Reviewer approves
		const approved = await reviewerCaller.submission.review({
			submissionId: resubmitted.id,
			decision: "APPROVE",
			comment: "Verified against weighbridge.",
		});
		expect(approved.status).toBe("APPROVED");
		expect(approved.reviewedByName).toBe("Vikram");
		expect(approved.events.map((e) => e.action)).toEqual([
			"APPROVED",
			"RESUBMITTED",
			"RETURNED",
			"SUBMITTED",
			"CREATED",
		]);

		// Now Meera's dashboard includes the approved Scope 1 & Scope 2 figures
		const dashAfterApprove = await headCaller.dashboard.summary({ year: 2026, quarter: "Q4" });
		const expectedScope1 = 9_800 * 2441 + 120_000 * 525;
		const expectedScope2 = 5_000 * 675;
		expect(dashAfterApprove.companyTotals.approvedScope1KgCo2).toBeCloseTo(expectedScope1, 2);
		expect(dashAfterApprove.companyTotals.approvedScope2KgCo2).toBeCloseTo(expectedScope2, 2);
		expect(dashAfterApprove.companyTotals.approvedSubmissionsCount).toBe(1);
	}, 60_000);

	it("enforces plant ownership, separation of duties, and company isolation", async () => {
		const dualCaller = callerFor(fx.dualOwnerReviewer);
		const owner1Caller = callerFor(fx.owner1);
		const outsiderCaller = callerFor(fx.outsider);

		// Owner 1 cannot submit for Plant 2
		await expect(
			owner1Caller.submission.submit({
				plantId: fx.plant2.id,
				year: 2026,
				month: 9,
				items: [{ factorKey: "grid_power", quantity: 2_000, unit: "MWh" }],
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		// Dual-role user submits for their own Plant 2
		const sub2 = await dualCaller.submission.submit({
			plantId: fx.plant2.id,
			year: 2026,
			month: 9,
			items: [{ factorKey: "grid_power", quantity: 2_000, unit: "MWh" }],
		});
		expect(sub2.canReview).toBe(false);

		// Dual-role user CANNOT approve their own plant's submission
		await expect(dualCaller.submission.review({ submissionId: sub2.id, decision: "APPROVE" })).rejects.toMatchObject({
			code: "FORBIDDEN",
		});

		// Outsider from another company cannot read or review it
		await expect(outsiderCaller.submission.byId({ id: sub2.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
		await expect(
			outsiderCaller.submission.review({ submissionId: sub2.id, decision: "APPROVE" }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});
});
