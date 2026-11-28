import { describe, expect, it } from "vitest";

import { parsePlantCsv } from "@/lib/csvImport";
import { computeSubmissionFlags, computeSubmissionTotals } from "@/lib/emissions";

describe("emissions calculations", () => {
	it("converts mixed units and separates Scope 1 and Scope 2", () => {
		const totals = computeSubmissionTotals(
			[
				{ factorKey: "coal", quantity: 11_000, unit: "t" },
				{ factorKey: "diesel", quantity: 95, unit: "kL", note: "DG sets + mining fleet" },
				{ factorKey: "grid_power", quantity: 12_300_000, unit: "kWh", note: "As per bill" },
				{ factorKey: "clinker", quantity: 101_700, unit: "t" },
			],
			"INTEGRATED",
		);

		// Scope 1: 11,000 * 2441 + 95,000 * 2.68 + 101,700 * 525
		const expectedScope1 = 11_000 * 2441 + 95_000 * 2.68 + 101_700 * 525;
		// Scope 2: 12,300 MWh * 675
		const expectedScope2 = 12_300 * 675;

		expect(totals.scope1KgCo2).toBeCloseTo(expectedScope1, 2);
		expect(totals.scope2KgCo2).toBeCloseTo(expectedScope2, 2);
		expect(totals.totalKgCo2).toBeCloseTo(expectedScope1 + expectedScope2, 2);
		expect(totals.clinkerTonnes).toBe(101_700);
	});

	it("rejects positive clinker on a grinding unit", () => {
		expect(() =>
			computeSubmissionTotals([{ factorKey: "clinker", quantity: 100, unit: "t" }], "GRINDING_UNIT"),
		).toThrow(/Grinding units/);
	});

	it("flags unusually high capacity utilization and month-over-month spikes", () => {
		const totals = computeSubmissionTotals(
			[
				{ factorKey: "coal", quantity: 30_000, unit: "t" },
				{ factorKey: "grid_power", quantity: 6_000, unit: "MWh" },
				{ factorKey: "clinker", quantity: 240_000, unit: "t" },
			],
			"INTEGRATED",
		);

		const flags = computeSubmissionFlags({
			plantType: "INTEGRATED",
			cementCapacityTpa: 2_400_000, // 200,000 t/month
			version: 2,
			totals,
			previous: {
				year: 2026,
				month: 9,
				scope1KgCo2: totals.scope1KgCo2 * 0.6,
				scope2KgCo2: totals.scope2KgCo2 * 0.6,
				items: [{ factorKey: "coal", normalizedQuantity: 15_000 }],
			},
		});

		const codes = flags.map((f) => f.code);
		expect(codes).toContain("RESUBMITTED");
		expect(codes).toContain("CLINKER_ABOVE_CAPACITY");
		expect(codes).toContain("SCOPE1_MOM_SWING");
		expect(codes).toContain("ITEM_MOM_SWING");
	});
});

describe("parsePlantCsv", () => {
	it("parses Chittorgarh-style CSV", () => {
		const csv = `Plant,P01 Nimbus Chittorgarh Works
Month,October 2026
Prepared by,Ravi Meena

Item,Quantity,Unit
Coal,35000,t
Petroleum coke,7600,t
Diesel,160000,L
Grid electricity,4500,MWh
Clinker produced,285800,t`;

		const parsed = parsePlantCsv(csv);
		expect(parsed.warnings).toEqual([]);
		expect(parsed.items).toEqual([
			{ factorKey: "coal", quantity: 35_000, unit: "t", note: null },
			{ factorKey: "petcoke", quantity: 7_600, unit: "t", note: null },
			{ factorKey: "diesel", quantity: 160_000, unit: "L", note: null },
			{ factorKey: "grid_power", quantity: 4_500, unit: "MWh", note: null },
			{ factorKey: "clinker", quantity: 285_800, unit: "t", note: null },
		]);
	});

	it("parses Nalgonda-style CSV with Indian commas, UOM aliases, and remarks", () => {
		const csv = `NIMBUS CEMENT LTD - NALGONDA WORKS
Monthly Energy & Production Report - Oct-26

S.No,Particulars,Qty,UOM,Remarks
1,Coal (Imported + Indian),"11,000",MT,
2,Pet Coke,"1,500",MT,
3,HSD,95,KL,DG sets + mining fleet
4,Power purchased (TSSPDCL),"1,23,00,000",kWh,As per bill
5,Clinker production,"1,01,700",MT,`;

		const parsed = parsePlantCsv(csv);
		expect(parsed.warnings).toEqual([]);
		expect(parsed.items).toEqual([
			{ factorKey: "coal", quantity: 11_000, unit: "t", note: null },
			{ factorKey: "petcoke", quantity: 1_500, unit: "t", note: null },
			{ factorKey: "diesel", quantity: 95, unit: "kL", note: "DG sets + mining fleet" },
			{ factorKey: "grid_power", quantity: 12_300_000, unit: "kWh", note: "As per bill" },
			{ factorKey: "clinker", quantity: 101_700, unit: "t", note: null },
		]);
	});

	it("parses Paradip-style CSV with typo in electricity and N/A clinker", () => {
		const csv = `Paradip GU - October 2026

Fuel / energy,Amount,Unit
Furnace oil (HAG),500,t
HSD,60,kL
Grid electicity,"30,60,000",kWh
Clinker produced,N/A,`;

		const parsed = parsePlantCsv(csv);
		expect(parsed.warnings).toEqual([]);
		expect(parsed.items).toEqual([
			{ factorKey: "furnace_oil", quantity: 500, unit: "t", note: null },
			{ factorKey: "diesel", quantity: 60, unit: "kL", note: null },
			{ factorKey: "grid_power", quantity: 3_060_000, unit: "kWh", note: null },
		]);
	});
});
