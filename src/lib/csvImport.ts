import type { EmissionFactorKey } from "@/lib/factors";
import type { SubmissionItemInput } from "@/lib/schemas/submission";
import { type Unit, isUnit } from "@/lib/units";

export type CsvImportResult = {
	items: SubmissionItemInput[];
	warnings: string[];
	detectedRows: number;
};

const UNIT_ALIASES: Record<string, Unit> = {
	t: "t",
	tonne: "t",
	tonnes: "t",
	mt: "t",
	kg: "kg",
	kgs: "kg",
	l: "L",
	ltr: "L",
	litre: "L",
	litres: "L",
	liter: "L",
	liters: "L",
	kl: "kL",
	kilolitre: "kL",
	kilolitres: "kL",
	kwh: "kWh",
	mwh: "MWh",
};

const ITEM_MATCHERS: Array<{ key: EmissionFactorKey; patterns: RegExp[] }> = [
	{ key: "petcoke", patterns: [/pet\s*coke/i, /petroleum\s*coke/i] },
	{ key: "coal", patterns: [/\bcoal\b/i] },
	{ key: "diesel", patterns: [/diesel/i, /\bhsd\b/i] },
	{ key: "furnace_oil", patterns: [/furnace\s*oil/i, /\bhag\b/i] },
	{ key: "grid_power", patterns: [/grid\s*electr?icity/i, /grid\s*power/i, /power\s*purchased/i, /electricity/i] },
	{ key: "clinker", patterns: [/clinker/i] },
];

/** Splits a single CSV line honoring quoted fields like "1,23,00,000". */
function splitCsvLine(line: string): string[] {
	const cells: string[] = [];
	let current = "";
	let inQuotes = false;

	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (ch === '"') {
			if (inQuotes && line[i + 1] === '"') {
				current += '"';
				i++;
			} else {
				inQuotes = !inQuotes;
			}
		} else if (ch === "," && !inQuotes) {
			cells.push(current.trim());
			current = "";
		} else {
			current += ch;
		}
	}
	cells.push(current.trim());
	return cells;
}

function normalizeUnit(raw: string): Unit | null {
	const cleaned = raw.trim();
	if (isUnit(cleaned)) {
		return cleaned;
	}
	return UNIT_ALIASES[cleaned.toLowerCase()] ?? null;
}

function parseIndianOrStandardNumber(raw: string): number | null {
	const cleaned = raw.replace(/,/g, "").trim();
	if (!cleaned || /^n\/?a$/i.test(cleaned) || cleaned === "-") {
		return null;
	}
	const num = Number(cleaned);
	return Number.isFinite(num) && num >= 0 ? num : null;
}

function matchFactorKey(label: string): EmissionFactorKey | null {
	for (const matcher of ITEM_MATCHERS) {
		if (matcher.patterns.some((re) => re.test(label))) {
			return matcher.key;
		}
	}
	return null;
}

/**
 * Parses the monthly spreadsheets plants send today (supporting formats like
 * Chittorgarh `Item,Quantity,Unit`, Nalgonda `S.No,Particulars,Qty,UOM,Remarks`,
 * and Paradip `Fuel / energy,Amount,Unit`).
 */
export function parsePlantCsv(csvText: string): CsvImportResult {
	const lines = csvText
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter((l) => l.length > 0);

	const warnings: string[] = [];
	const itemsMap = new Map<EmissionFactorKey, SubmissionItemInput>();
	let headerCols: { itemIdx: number; qtyIdx: number; unitIdx: number; noteIdx: number } | null = null;
	let detectedRows = 0;

	for (const line of lines) {
		const cells = splitCsvLine(line);
		const lower = cells.map((c) => c.toLowerCase());

		if (!headerCols) {
			const itemIdx = lower.findIndex((c) =>
				["item", "particulars", "fuel / energy", "fuel", "description"].includes(c),
			);
			const qtyIdx = lower.findIndex((c) => ["quantity", "qty", "amount", "value"].includes(c));
			const unitIdx = lower.findIndex((c) => ["unit", "uom", "units"].includes(c));
			if (itemIdx !== -1 && qtyIdx !== -1 && unitIdx !== -1) {
				const noteIdx = lower.findIndex((c) => ["remarks", "remark", "note", "notes"].includes(c));
				headerCols = { itemIdx, qtyIdx, unitIdx, noteIdx };
			}
			continue;
		}

		const rawItem = cells[headerCols.itemIdx] ?? "";
		const rawQty = cells[headerCols.qtyIdx] ?? "";
		const rawUnit = cells[headerCols.unitIdx] ?? "";
		const rawNote = headerCols.noteIdx >= 0 ? (cells[headerCols.noteIdx] ?? "") : "";

		if (!rawItem) {
			continue;
		}

		const factorKey = matchFactorKey(rawItem);
		if (!factorKey) {
			warnings.push(`Skipped unrecognized row "${rawItem}".`);
			continue;
		}

		const quantity = parseIndianOrStandardNumber(rawQty);
		if (quantity === null) {
			if (/^n\/?a$/i.test(rawQty.trim())) {
				continue;
			}
			warnings.push(`Could not parse quantity "${rawQty}" for "${rawItem}".`);
			continue;
		}

		const unit = normalizeUnit(rawUnit);
		if (!unit) {
			warnings.push(`Unsupported unit "${rawUnit}" for "${rawItem}".`);
			continue;
		}

		detectedRows++;
		itemsMap.set(factorKey, {
			factorKey,
			quantity,
			unit,
			note: rawNote || null,
		});
	}

	if (!headerCols) {
		warnings.push("Could not find a table header row (expected columns like Item, Quantity, Unit).");
	}

	return {
		items: Array.from(itemsMap.values()),
		warnings,
		detectedRows,
	};
}
