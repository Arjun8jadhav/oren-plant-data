import { EMISSION_FACTORS, type EmissionFactor, type EmissionFactorKey } from "@/lib/factors";
import type { PlantTypeValue } from "@/lib/schemas/plant";
import type { QuarterValue, SubmissionFlag, SubmissionItemInput } from "@/lib/schemas/submission";
import { type Dimension, UNITS, type Unit, convert, isUnit } from "@/lib/units";

export const FACTOR_BY_KEY: Record<EmissionFactorKey, EmissionFactor> = Object.fromEntries(
	EMISSION_FACTORS.map((factor) => [factor.key, factor]),
) as Record<EmissionFactorKey, EmissionFactor>;

export const ALLOWED_UNITS_BY_DIMENSION: Record<Dimension, readonly Unit[]> = {
	mass: ["t", "kg", "Mt"],
	volume: ["L", "kL"],
	energy: ["MWh", "kWh"],
};

export function allowedUnitsForFactor(factorKey: EmissionFactorKey): readonly Unit[] {
	const factor = FACTOR_BY_KEY[factorKey];
	const dimension = UNITS[factor.unit].dimension;
	return ALLOWED_UNITS_BY_DIMENSION[dimension];
}

export type ComputedSubmissionItem = {
	factorKey: EmissionFactorKey;
	quantity: number;
	unit: Unit;
	normalizedQuantity: number;
	factorUnit: Unit;
	kgCo2PerUnit: number;
	factorSource: string;
	scope: 1 | 2;
	co2Kg: number;
	note: string | null;
};

/** Converts one input item into its factor's unit and calculates CO2 in kg. */
export function computeItemEmission(input: SubmissionItemInput): ComputedSubmissionItem {
	const factor = FACTOR_BY_KEY[input.factorKey];
	if (!isUnit(input.unit)) {
		throw new Error(`Unsupported unit "${input.unit}" for ${factor.label}.`);
	}
	const normalizedQuantity = convert(input.quantity, input.unit, factor.unit);
	const co2Kg = normalizedQuantity * factor.kgCo2PerUnit;
	return {
		factorKey: input.factorKey,
		quantity: input.quantity,
		unit: input.unit,
		normalizedQuantity,
		factorUnit: factor.unit,
		kgCo2PerUnit: factor.kgCo2PerUnit,
		factorSource: factor.source,
		scope: factor.scope,
		co2Kg,
		note: input.note?.trim() ? input.note.trim() : null,
	};
}

export type ComputedSubmissionTotals = {
	items: ComputedSubmissionItem[];
	scope1KgCo2: number;
	scope2KgCo2: number;
	totalKgCo2: number;
	clinkerTonnes: number | null;
};

/** Computes emissions across all entered items, checking plant-type applicability. */
export function computeSubmissionTotals(
	rawItems: SubmissionItemInput[],
	plantType: PlantTypeValue,
): ComputedSubmissionTotals {
	const deduped = new Map<EmissionFactorKey, SubmissionItemInput>();
	for (const item of rawItems) {
		deduped.set(item.factorKey, item);
	}

	const items: ComputedSubmissionItem[] = [];
	let scope1KgCo2 = 0;
	let scope2KgCo2 = 0;
	let clinkerTonnes: number | null = null;

	for (const input of deduped.values()) {
		if (plantType === "GRINDING_UNIT" && input.factorKey === "clinker") {
			if (input.quantity > 0) {
				throw new Error("Grinding units do not operate a kiln and cannot report clinker production.");
			}
			continue;
		}
		const computed = computeItemEmission(input);
		items.push(computed);
		if (computed.scope === 1) {
			scope1KgCo2 += computed.co2Kg;
		} else {
			scope2KgCo2 += computed.co2Kg;
		}
		if (computed.factorKey === "clinker") {
			clinkerTonnes = computed.normalizedQuantity;
		}
	}

	return {
		items,
		scope1KgCo2,
		scope2KgCo2,
		totalKgCo2: scope1KgCo2 + scope2KgCo2,
		clinkerTonnes,
	};
}

export type PreviousBaseline = {
	year: number;
	month: number;
	scope1KgCo2: number;
	scope2KgCo2: number;
	items: { factorKey: string; normalizedQuantity: number }[];
};

const MOM_THRESHOLD = 0.3;
const ITEM_MOM_THRESHOLD = 0.4;

/** Generates anomaly and review-attention flags so reviewers focus on unusual numbers. */
export function computeSubmissionFlags(params: {
	plantType: PlantTypeValue;
	cementCapacityTpa: number;
	version: number;
	totals: ComputedSubmissionTotals;
	previous: PreviousBaseline | null;
}): SubmissionFlag[] {
	const { plantType, cementCapacityTpa, version, totals, previous } = params;
	const flags: SubmissionFlag[] = [];
	const monthlyCapacityT = cementCapacityTpa / 12;

	if (version > 1) {
		flags.push({
			code: "RESUBMITTED",
			severity: "info",
			message: `Resubmission (v${version}) following earlier reviewer feedback.`,
		});
	}

	const hasAnyFuelOrPower = totals.items.some((item) => item.factorKey !== "clinker" && item.quantity > 0);

	if (plantType === "INTEGRATED") {
		if ((totals.clinkerTonnes ?? 0) === 0 && hasAnyFuelOrPower) {
			flags.push({
				code: "CLINKER_MISSING",
				severity: "warning",
				factorKey: "clinker",
				message: "Integrated plant has fuel or power usage, but clinker production is 0 or missing.",
			});
		} else if (totals.clinkerTonnes !== null && totals.clinkerTonnes > monthlyCapacityT * 1.05) {
			const pct = Math.round((totals.clinkerTonnes / monthlyCapacityT) * 100);
			flags.push({
				code: "CLINKER_ABOVE_CAPACITY",
				severity: "warning",
				factorKey: "clinker",
				message: `Clinker reported (${pct}% of monthly cement capacity) exceeds normal kiln output.`,
			});
		} else if (
			totals.clinkerTonnes !== null &&
			totals.clinkerTonnes > 0 &&
			totals.clinkerTonnes < monthlyCapacityT * 0.25
		) {
			const pct = Math.round((totals.clinkerTonnes / monthlyCapacityT) * 100);
			flags.push({
				code: "CLINKER_LOW_UTILIZATION",
				severity: "warning",
				factorKey: "clinker",
				message: `Clinker output is unusually low (${pct}% of monthly capacity). Confirm kiln shutdown or maintenance.`,
			});
		}
	}

	const gridItem = totals.items.find((item) => item.factorKey === "grid_power");
	if ((!gridItem || gridItem.quantity === 0) && hasAnyFuelOrPower) {
		flags.push({
			code: "GRID_POWER_ZERO",
			severity: "warning",
			factorKey: "grid_power",
			message: "Grid electricity is 0 or missing for this month.",
		});
	}

	if (previous) {
		const prevLabel = formatMonthShort(previous.year, previous.month);
		checkDelta(
			flags,
			"SCOPE1_MOM_SWING",
			"Scope 1 CO2",
			totals.scope1KgCo2,
			previous.scope1KgCo2,
			prevLabel,
			MOM_THRESHOLD,
		);
		checkDelta(
			flags,
			"SCOPE2_MOM_SWING",
			"Scope 2 CO2",
			totals.scope2KgCo2,
			previous.scope2KgCo2,
			prevLabel,
			MOM_THRESHOLD,
		);

		const prevItemMap = new Map(previous.items.map((item) => [item.factorKey, item.normalizedQuantity]));
		for (const item of totals.items) {
			const prevQty = prevItemMap.get(item.factorKey);
			if (prevQty && prevQty > 0 && item.normalizedQuantity > 0) {
				const delta = (item.normalizedQuantity - prevQty) / prevQty;
				if (Math.abs(delta) >= ITEM_MOM_THRESHOLD) {
					const label = FACTOR_BY_KEY[item.factorKey].label;
					const dir = delta > 0 ? "up" : "down";
					flags.push({
						code: "ITEM_MOM_SWING",
						severity: "warning",
						factorKey: item.factorKey,
						message: `${label} is ${dir} ${Math.round(Math.abs(delta) * 100)}% vs ${prevLabel}.`,
					});
				}
			}
		}
	}

	return flags;
}

function checkDelta(
	flags: SubmissionFlag[],
	code: string,
	label: string,
	current: number,
	previous: number,
	prevLabel: string,
	threshold: number,
) {
	if (previous <= 0 || current <= 0) {
		return;
	}
	const delta = (current - previous) / previous;
	if (Math.abs(delta) >= threshold) {
		const dir = delta > 0 ? "higher" : "lower";
		flags.push({
			code,
			severity: "warning",
			message: `${label} is ${Math.round(Math.abs(delta) * 100)}% ${dir} than ${prevLabel}.`,
		});
	}
}

const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const MONTH_NAMES_FULL = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
] as const;

export function formatMonthShort(year: number, month: number): string {
	return `${MONTH_NAMES_SHORT[month - 1] ?? month} ${year}`;
}

export function formatMonthFull(year: number, month: number): string {
	return `${MONTH_NAMES_FULL[month - 1] ?? month} ${year}`;
}

export function getMonthsForQuarter(quarter: QuarterValue): number[] {
	switch (quarter) {
		case "Q1":
			return [1, 2, 3];
		case "Q2":
			return [4, 5, 6];
		case "Q3":
			return [7, 8, 9];
		case "Q4":
			return [10, 11, 12];
		case "ALL":
			return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
	}
}

/** Converts kg CO2 to tonnes CO2 (tCO2). */
export function kgToTonnes(kg: number): number {
	return kg / 1_000;
}
