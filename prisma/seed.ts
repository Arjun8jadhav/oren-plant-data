// Sample companies, plants and users. Safe to run again: existing rows are left as they are.
import { PrismaClient } from "@prisma/client";

import { ROLES, type Role } from "@/lib/roles";
import type { PlantTypeValue } from "@/lib/schemas/plant";
import type { SaveSubmissionInput } from "@/lib/schemas/submission";
import { updatePlant } from "@/server/services/plant";
import { getSessionUser } from "@/server/services/session";
import { reviewMonthlySubmission, saveSubmissionDraft, submitMonthlySubmission } from "@/server/services/submission";

const prisma = new PrismaClient();

type SeedPlant = { code: string; name: string; town: string; state: string; type: PlantTypeValue; capacityMt: number };
type SeedUser = { name: string; email: string; roles: Role[]; plantCodes?: string[] };
type SeedCompany = { name: string; plants: SeedPlant[]; users: SeedUser[] };

const COMPANIES: SeedCompany[] = [
	{
		name: "Nimbus Cement Ltd",
		plants: [
			{
				code: "P01",
				name: "Nimbus Chittorgarh Works",
				town: "Chittorgarh",
				state: "Rajasthan",
				type: "INTEGRATED",
				capacityMt: 4.0,
			},
			{
				code: "P02",
				name: "Nimbus Satna Works",
				town: "Satna",
				state: "Madhya Pradesh",
				type: "INTEGRATED",
				capacityMt: 3.5,
			},
			{
				code: "P03",
				name: "Nimbus Chandrapur Works",
				town: "Chandrapur",
				state: "Maharashtra",
				type: "INTEGRATED",
				capacityMt: 3.0,
			},
			{
				code: "P04",
				name: "Nimbus Nalgonda Works",
				town: "Nalgonda",
				state: "Telangana",
				type: "INTEGRATED",
				capacityMt: 2.5,
			},
			{
				code: "P05",
				name: "Nimbus Ariyalur Works",
				town: "Ariyalur",
				state: "Tamil Nadu",
				type: "INTEGRATED",
				capacityMt: 2.0,
			},
			{
				code: "P06",
				name: "Nimbus Baloda Bazar Works",
				town: "Baloda Bazar",
				state: "Chhattisgarh",
				type: "INTEGRATED",
				capacityMt: 2.5,
			},
			{
				code: "P07",
				name: "Nimbus Mundra Grinding Unit",
				town: "Mundra",
				state: "Gujarat",
				type: "GRINDING_UNIT",
				capacityMt: 2.0,
			},
			{
				code: "P08",
				name: "Nimbus Paradip Grinding Unit",
				town: "Paradip",
				state: "Odisha",
				type: "GRINDING_UNIT",
				capacityMt: 1.5,
			},
			{
				code: "P09",
				name: "Nimbus Durgapur Grinding Unit",
				town: "Durgapur",
				state: "West Bengal",
				type: "GRINDING_UNIT",
				capacityMt: 1.5,
			},
		],
		users: [
			{ name: "Ravi Meena", email: "ravi.meena@nimbuscement.in", roles: [ROLES.DATA_OWNER], plantCodes: ["P01"] },
			{ name: "Anita Tiwari", email: "anita.tiwari@nimbuscement.in", roles: [ROLES.DATA_OWNER], plantCodes: ["P02"] },
			{
				name: "Suresh Wankhede",
				email: "suresh.wankhede@nimbuscement.in",
				roles: [ROLES.DATA_OWNER],
				plantCodes: ["P03"],
			},
			{ name: "Lakshmi Reddy", email: "lakshmi.reddy@nimbuscement.in", roles: [ROLES.DATA_OWNER], plantCodes: ["P04"] },
			{ name: "Karthik Raja", email: "karthik.raja@nimbuscement.in", roles: [ROLES.DATA_OWNER], plantCodes: ["P05"] },
			{ name: "Deepak Sahu", email: "deepak.sahu@nimbuscement.in", roles: [ROLES.DATA_OWNER], plantCodes: ["P06"] },
			{ name: "Hetal Patel", email: "hetal.patel@nimbuscement.in", roles: [ROLES.DATA_OWNER], plantCodes: ["P07"] },
			{
				name: "Sasmita Mohanty",
				email: "sasmita.mohanty@nimbuscement.in",
				roles: [ROLES.DATA_OWNER],
				plantCodes: ["P08"],
			},
			{ name: "Arijit Ghosh", email: "arijit.ghosh@nimbuscement.in", roles: [ROLES.DATA_OWNER], plantCodes: ["P09"] },
			{
				name: "Priya Nair",
				email: "priya.nair@nimbuscement.in",
				roles: [ROLES.REVIEWER, ROLES.DATA_OWNER],
				plantCodes: ["P05"],
			},
			{ name: "Vikram Joshi", email: "vikram.joshi@nimbuscement.in", roles: [ROLES.REVIEWER] },
			{ name: "Meera Iyer", email: "meera.iyer@nimbuscement.in", roles: [ROLES.SUSTAINABILITY_HEAD] },
		],
	},
	{
		name: "Kestrel Cement Ltd",
		plants: [
			{
				code: "P01",
				name: "Kestrel Bhiwani Works",
				town: "Bhiwani",
				state: "Haryana",
				type: "INTEGRATED",
				capacityMt: 2.5,
			},
			{
				code: "P02",
				name: "Kestrel Kurnool Grinding Unit",
				town: "Kurnool",
				state: "Andhra Pradesh",
				type: "GRINDING_UNIT",
				capacityMt: 1.0,
			},
		],
		users: [{ name: "Rohan Kapoor", email: "rohan.kapoor@kestrelcement.in", roles: [ROLES.SUSTAINABILITY_HEAD] }],
	},
];

async function seedCompany(seed: SeedCompany) {
	const company = await prisma.company.upsert({ where: { name: seed.name }, create: { name: seed.name }, update: {} });

	for (const plant of seed.plants) {
		const { capacityMt, ...fields } = plant;
		await prisma.plant.upsert({
			where: { companyId_code: { companyId: company.id, code: plant.code } },
			create: { ...fields, cementCapacityTpa: Math.round(capacityMt * 1_000_000), companyId: company.id },
			update: {},
		});
	}

	for (const user of seed.users) {
		const { plantCodes = [], ...fields } = user;
		await prisma.user.upsert({
			where: { email: user.email },
			create: {
				...fields,
				companyId: company.id,
				plants: { connect: plantCodes.map((code) => ({ companyId_code: { companyId: company.id, code } })) },
			},
			update: {},
		});
	}
	return company;
}

/** One recorded change, so the plant page has some history: P06 was expanded from 2.5 to 3.0 Mt a year. */
async function seedExpansion(companyId: string) {
	const plant = await prisma.plant.findUniqueOrThrow({ where: { companyId_code: { companyId, code: "P06" } } });
	const hasHistory = await prisma.changeLog.count({ where: { companyId, entityType: "plant", entityId: plant.id } });
	if (hasHistory > 0) {
		return;
	}
	const head = await prisma.user.findUniqueOrThrow({ where: { email: "meera.iyer@nimbuscement.in" } });
	const user = await getSessionUser(prisma, head.id);
	if (!user) {
		throw new Error("Seed user Meera Iyer is missing.");
	}
	await updatePlant(prisma, user, {
		id: plant.id,
		name: plant.name,
		town: plant.town,
		state: plant.state,
		cementCapacityTpa: 3_000_000,
	});
}

async function seedSampleSubmissions(companyId: string) {
	const existingCount = await prisma.monthlySubmission.count({ where: { companyId } });
	if (existingCount > 0) {
		return;
	}

	const [plants, users] = await Promise.all([
		prisma.plant.findMany({ where: { companyId }, include: { dataOwners: true } }),
		prisma.user.findMany({ where: { companyId } }),
	]);
	const plantByCode = new Map(plants.map((p) => [p.code, p]));
	const reviewerRow = users.find((u) => u.email === "vikram.joshi@nimbuscement.in");
	if (!reviewerRow) {
		return;
	}
	const reviewer = await getSessionUser(prisma, reviewerRow.id);
	if (!reviewer) {
		return;
	}

	const ownerSessionByPlantCode = new Map<string, NonNullable<Awaited<ReturnType<typeof getSessionUser>>>>();
	for (const plant of plants) {
		const primaryOwner = plant.dataOwners[0];
		if (primaryOwner) {
			const session = await getSessionUser(prisma, primaryOwner.id);
			if (session) {
				ownerSessionByPlantCode.set(plant.code, session);
			}
		}
	}

	type SeedMonthSpec = {
		code: string;
		year: number;
		month: number;
		action: "APPROVE" | "SUBMIT" | "RETURN" | "DRAFT";
		ownerNote?: string;
		reviewComment?: string;
		items: SaveSubmissionInput["items"];
	};

	const specs: SeedMonthSpec[] = [
		// August 2026: Approved baseline across all 9 plants
		{
			code: "P01",
			year: 2026,
			month: 8,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 33_800, unit: "t" },
				{ factorKey: "petcoke", quantity: 7_200, unit: "t" },
				{ factorKey: "diesel", quantity: 152_000, unit: "L" },
				{ factorKey: "grid_power", quantity: 4_350, unit: "MWh" },
				{ factorKey: "clinker", quantity: 274_500, unit: "t" },
			],
		},
		{
			code: "P02",
			year: 2026,
			month: 8,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 28_500, unit: "t" },
				{ factorKey: "petcoke", quantity: 5_900, unit: "t" },
				{ factorKey: "diesel", quantity: 128_000, unit: "L" },
				{ factorKey: "grid_power", quantity: 5_100, unit: "MWh" },
				{ factorKey: "clinker", quantity: 236_000, unit: "t" },
			],
		},
		{
			code: "P03",
			year: 2026,
			month: 8,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 24_000, unit: "t" },
				{ factorKey: "petcoke", quantity: 4_200, unit: "t" },
				{ factorKey: "diesel", quantity: 110_000, unit: "L" },
				{ factorKey: "grid_power", quantity: 4_800, unit: "MWh" },
				{ factorKey: "clinker", quantity: 198_000, unit: "t" },
			],
		},
		{
			code: "P04",
			year: 2026,
			month: 8,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 10_600, unit: "t" },
				{ factorKey: "petcoke", quantity: 1_450, unit: "t" },
				{ factorKey: "diesel", quantity: 90, unit: "kL" },
				{ factorKey: "grid_power", quantity: 7_800, unit: "MWh" },
				{ factorKey: "clinker", quantity: 99_200, unit: "t" },
			],
		},
		{
			code: "P05",
			year: 2026,
			month: 8,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 15_200, unit: "t" },
				{ factorKey: "petcoke", quantity: 3_100, unit: "t" },
				{ factorKey: "diesel", quantity: 78, unit: "kL" },
				{ factorKey: "grid_power", quantity: 3_600, unit: "MWh" },
				{ factorKey: "clinker", quantity: 131_000, unit: "t" },
			],
		},
		{
			code: "P06",
			year: 2026,
			month: 8,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 22_400, unit: "t" },
				{ factorKey: "petcoke", quantity: 4_600, unit: "t" },
				{ factorKey: "diesel", quantity: 98, unit: "kL" },
				{ factorKey: "grid_power", quantity: 4_200, unit: "MWh" },
				{ factorKey: "clinker", quantity: 186_000, unit: "t" },
			],
		},
		{
			code: "P07",
			year: 2026,
			month: 8,
			action: "APPROVE",
			items: [
				{ factorKey: "furnace_oil", quantity: 620, unit: "t" },
				{ factorKey: "diesel", quantity: 72, unit: "kL" },
				{ factorKey: "grid_power", quantity: 4_100, unit: "MWh" },
			],
		},
		{
			code: "P08",
			year: 2026,
			month: 8,
			action: "APPROVE",
			items: [
				{ factorKey: "furnace_oil", quantity: 480, unit: "t" },
				{ factorKey: "diesel", quantity: 58, unit: "kL" },
				{ factorKey: "grid_power", quantity: 2_950, unit: "MWh" },
			],
		},
		{
			code: "P09",
			year: 2026,
			month: 8,
			action: "APPROVE",
			items: [
				{ factorKey: "furnace_oil", quantity: 450, unit: "t" },
				{ factorKey: "diesel", quantity: 55, unit: "kL" },
				{ factorKey: "grid_power", quantity: 2_820, unit: "MWh" },
			],
		},
		// September 2026: Approved baseline across all 9 plants
		{
			code: "P01",
			year: 2026,
			month: 9,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 34_400, unit: "t" },
				{ factorKey: "petcoke", quantity: 7_450, unit: "t" },
				{ factorKey: "diesel", quantity: 155_000, unit: "L" },
				{ factorKey: "grid_power", quantity: 4_420, unit: "MWh" },
				{ factorKey: "clinker", quantity: 280_200, unit: "t" },
			],
		},
		{
			code: "P02",
			year: 2026,
			month: 9,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 29_100, unit: "t" },
				{ factorKey: "petcoke", quantity: 6_050, unit: "t" },
				{ factorKey: "diesel", quantity: 132_000, unit: "L" },
				{ factorKey: "grid_power", quantity: 5_220, unit: "MWh" },
				{ factorKey: "clinker", quantity: 241_500, unit: "t" },
			],
		},
		{
			code: "P03",
			year: 2026,
			month: 9,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 24_500, unit: "t" },
				{ factorKey: "petcoke", quantity: 4_300, unit: "t" },
				{ factorKey: "diesel", quantity: 112_000, unit: "L" },
				{ factorKey: "grid_power", quantity: 4_850, unit: "MWh" },
				{ factorKey: "clinker", quantity: 202_000, unit: "t" },
			],
		},
		{
			code: "P04",
			year: 2026,
			month: 9,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 10_800, unit: "t" },
				{ factorKey: "petcoke", quantity: 1_480, unit: "t" },
				{ factorKey: "diesel", quantity: 92, unit: "kL" },
				{ factorKey: "grid_power", quantity: 8_100, unit: "MWh" },
				{ factorKey: "clinker", quantity: 100_400, unit: "t" },
			],
		},
		{
			code: "P05",
			year: 2026,
			month: 9,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 15_600, unit: "t" },
				{ factorKey: "petcoke", quantity: 3_180, unit: "t" },
				{ factorKey: "diesel", quantity: 80, unit: "kL" },
				{ factorKey: "grid_power", quantity: 3_720, unit: "MWh" },
				{ factorKey: "clinker", quantity: 134_500, unit: "t" },
			],
		},
		{
			code: "P06",
			year: 2026,
			month: 9,
			action: "APPROVE",
			items: [
				{ factorKey: "coal", quantity: 23_100, unit: "t" },
				{ factorKey: "petcoke", quantity: 4_750, unit: "t" },
				{ factorKey: "diesel", quantity: 101, unit: "kL" },
				{ factorKey: "grid_power", quantity: 4_300, unit: "MWh" },
				{ factorKey: "clinker", quantity: 192_000, unit: "t" },
			],
		},
		{
			code: "P07",
			year: 2026,
			month: 9,
			action: "APPROVE",
			items: [
				{ factorKey: "furnace_oil", quantity: 640, unit: "t" },
				{ factorKey: "diesel", quantity: 74, unit: "kL" },
				{ factorKey: "grid_power", quantity: 4_250, unit: "MWh" },
			],
		},
		{
			code: "P08",
			year: 2026,
			month: 9,
			action: "APPROVE",
			items: [
				{ factorKey: "furnace_oil", quantity: 490, unit: "t" },
				{ factorKey: "diesel", quantity: 59, unit: "kL" },
				{ factorKey: "grid_power", quantity: 3_010, unit: "MWh" },
			],
		},
		{
			code: "P09",
			year: 2026,
			month: 9,
			action: "APPROVE",
			items: [
				{ factorKey: "furnace_oil", quantity: 460, unit: "t" },
				{ factorKey: "diesel", quantity: 56, unit: "kL" },
				{ factorKey: "grid_power", quantity: 2_890, unit: "MWh" },
			],
		},
		// October 2026: Mix of statuses across plants (matching samples/ CSVs for P01, P04, P08)
		{
			code: "P01",
			year: 2026,
			month: 10,
			action: "SUBMIT",
			ownerNote: "Entered from October monthly log.",
			items: [
				{ factorKey: "coal", quantity: 35_000, unit: "t" },
				{ factorKey: "petcoke", quantity: 7_600, unit: "t" },
				{ factorKey: "diesel", quantity: 160_000, unit: "L" },
				{ factorKey: "grid_power", quantity: 4_500, unit: "MWh" },
				{ factorKey: "clinker", quantity: 285_800, unit: "t" },
			],
		},
		{
			code: "P02",
			year: 2026,
			month: 10,
			action: "APPROVE",
			reviewComment: "Checked against Q4 target baseline.",
			items: [
				{ factorKey: "coal", quantity: 29_400, unit: "t" },
				{ factorKey: "petcoke", quantity: 6_100, unit: "t" },
				{ factorKey: "diesel", quantity: 134_000, unit: "L" },
				{ factorKey: "grid_power", quantity: 5_280, unit: "MWh" },
				{ factorKey: "clinker", quantity: 244_000, unit: "t" },
			],
		},
		{
			code: "P03",
			year: 2026,
			month: 10,
			action: "RETURN",
			reviewComment:
				"Pet coke jumped 55% vs September while clinker rose only 4%. Please verify fuel receipts and resubmit.",
			items: [
				{ factorKey: "coal", quantity: 24_800, unit: "t" },
				{ factorKey: "petcoke", quantity: 6_680, unit: "t" },
				{ factorKey: "diesel", quantity: 114_000, unit: "L" },
				{ factorKey: "grid_power", quantity: 4_920, unit: "MWh" },
				{ factorKey: "clinker", quantity: 210_000, unit: "t" },
			],
		},
		{
			code: "P04",
			year: 2026,
			month: 10,
			action: "SUBMIT",
			ownerNote: "Imported from Nalgonda Oct-26 report.",
			items: [
				{ factorKey: "coal", quantity: 11_000, unit: "t" },
				{ factorKey: "petcoke", quantity: 1_500, unit: "t" },
				{ factorKey: "diesel", quantity: 95, unit: "kL", note: "DG sets + mining fleet" },
				{ factorKey: "grid_power", quantity: 12_300_000, unit: "kWh", note: "As per bill" },
				{ factorKey: "clinker", quantity: 101_700, unit: "t" },
			],
		},
		{
			code: "P05",
			year: 2026,
			month: 10,
			action: "SUBMIT",
			items: [
				{ factorKey: "coal", quantity: 15_800, unit: "t" },
				{ factorKey: "petcoke", quantity: 3_250, unit: "t" },
				{ factorKey: "diesel", quantity: 81, unit: "kL" },
				{ factorKey: "grid_power", quantity: 3_760, unit: "MWh" },
				{ factorKey: "clinker", quantity: 136_000, unit: "t" },
			],
		},
		{
			code: "P06",
			year: 2026,
			month: 10,
			action: "DRAFT",
			ownerNote: "Waiting on final diesel invoice before submitting.",
			items: [
				{ factorKey: "coal", quantity: 23_400, unit: "t" },
				{ factorKey: "petcoke", quantity: 4_800, unit: "t" },
				{ factorKey: "grid_power", quantity: 4_350, unit: "MWh" },
				{ factorKey: "clinker", quantity: 194_000, unit: "t" },
			],
		},
		{
			code: "P07",
			year: 2026,
			month: 10,
			action: "APPROVE",
			reviewComment: "Consistent with prior months.",
			items: [
				{ factorKey: "furnace_oil", quantity: 650, unit: "t" },
				{ factorKey: "diesel", quantity: 75, unit: "kL" },
				{ factorKey: "grid_power", quantity: 4_300, unit: "MWh" },
			],
		},
		{
			code: "P08",
			year: 2026,
			month: 10,
			action: "SUBMIT",
			items: [
				{ factorKey: "furnace_oil", quantity: 500, unit: "t" },
				{ factorKey: "diesel", quantity: 60, unit: "kL" },
				{ factorKey: "grid_power", quantity: 3_060_000, unit: "kWh" },
			],
		},
	];

	for (const spec of specs) {
		const plant = plantByCode.get(spec.code);
		const owner = ownerSessionByPlantCode.get(spec.code);
		if (!plant || !owner) {
			continue;
		}
		const payload: SaveSubmissionInput = {
			plantId: plant.id,
			year: spec.year,
			month: spec.month,
			ownerNote: spec.ownerNote ?? null,
			items: spec.items,
		};

		if (spec.action === "DRAFT") {
			await saveSubmissionDraft(prisma, owner, payload);
			continue;
		}
		const submitted = await submitMonthlySubmission(prisma, owner, payload);
		if (spec.action === "APPROVE") {
			await reviewMonthlySubmission(prisma, reviewer, {
				submissionId: submitted.id,
				decision: "APPROVE",
				comment: spec.reviewComment,
			});
		} else if (spec.action === "RETURN") {
			await reviewMonthlySubmission(prisma, reviewer, {
				submissionId: submitted.id,
				decision: "RETURN",
				comment: spec.reviewComment,
			});
		}
	}
}

async function main() {
	// One at a time, so the sample data comes out the same on every machine.
	const seeded = [];
	for (const seed of COMPANIES) {
		seeded.push(await seedCompany(seed));
	}
	await seedExpansion(seeded[0].id);
	await seedSampleSubmissions(seeded[0].id);
	const [companies, plants, users, submissions] = await Promise.all([
		prisma.company.count(),
		prisma.plant.count(),
		prisma.user.count(),
		prisma.monthlySubmission.count(),
	]);
	console.log(`Seeded: ${companies} companies, ${plants} plants, ${users} users, ${submissions} submissions.`);
}

main()
	.catch((error) => {
		console.error(error);
		process.exit(1);
	})
	.finally(() => prisma.$disconnect());
