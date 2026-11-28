import { FileSpreadsheet, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import toast from "react-hot-toast";

import { OrenButton } from "@/components/ui/OrenButton";
import { OrenTextarea } from "@/components/ui/OrenTextarea";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { parsePlantCsv } from "@/lib/csvImport";
import { FACTOR_BY_KEY } from "@/lib/emissions";
import { formatNumber } from "@/lib/format";
import type { PlantTypeValue } from "@/lib/schemas/plant";
import type { SubmissionItemInput } from "@/lib/schemas/submission";

export function CsvImportDialog({
	plantType,
	disabled,
	onApply,
}: {
	plantType: PlantTypeValue;
	disabled?: boolean;
	onApply: (items: SubmissionItemInput[]) => void;
}) {
	const [open, setOpen] = useState(false);
	const [csvText, setCsvText] = useState("");

	const parsed = useMemo(() => {
		if (!csvText.trim()) {
			return null;
		}
		return parsePlantCsv(csvText);
	}, [csvText]);

	const applicableItems = useMemo(() => {
		if (!parsed) {
			return [];
		}
		return parsed.items.filter((item) => !(plantType === "GRINDING_UNIT" && item.factorKey === "clinker"));
	}, [parsed, plantType]);

	async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		if (!file) {
			return;
		}
		const text = await file.text();
		setCsvText(text);
	}

	function handleApply() {
		if (applicableItems.length === 0) {
			toast.error("No matching fuel, electricity, or clinker rows found in the CSV.");
			return;
		}
		onApply(applicableItems);
		toast.success(`Imported ${applicableItems.length} items from CSV.`);
		setOpen(false);
		setCsvText("");
	}

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>
				<OrenButton
					variant="secondary"
					size="sm"
					leftIcon={<FileSpreadsheet />}
					disabled={disabled}
					data-testid="csv-import-open"
				>
					Import CSV
				</OrenButton>
			</DialogTrigger>
			<DialogContent size="xl" closeButtonDataTestId="csv-import-close">
				<DialogHeader>
					<DialogTitle>Import monthly spreadsheet (CSV)</DialogTitle>
					<DialogDescription>
						Upload a plant CSV or paste rows from Excel. Supports Indian number formatting, MT/kL/kWh units, and
						remarks.
					</DialogDescription>
				</DialogHeader>
				<DialogBody scrollable className="flex flex-col gap-4">
					<label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong bg-surface-muted/50 px-4 py-3 text-sm font-medium text-text-primary hover:bg-surface-hover">
						<Upload className="size-4 text-text-secondary" aria-hidden />
						<span>Choose a .csv file from your computer</span>
						<input type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileChange} />
					</label>

					<OrenTextarea
						label="Or paste CSV contents"
						rows={6}
						placeholder={"Item,Quantity,Unit\nCoal,35000,t\nGrid electricity,4500,MWh"}
						value={csvText}
						onChange={(e) => setCsvText(e.target.value)}
						data-testid="csv-import-text"
					/>

					{parsed && (
						<div className="flex flex-col gap-2 rounded-lg border border-border-default bg-surface-muted/40 p-3">
							<p className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
								Preview ({applicableItems.length} items matched)
							</p>
							{applicableItems.length > 0 && (
								<ul className="flex flex-col gap-1 text-sm text-text-primary">
									{applicableItems.map((item) => (
										<li key={item.factorKey} className="flex items-center justify-between gap-2">
											<span>{FACTOR_BY_KEY[item.factorKey].label}</span>
											<span className="font-medium">
												{formatNumber(item.quantity, 2)} {item.unit}
												{item.note ? ` · ${item.note}` : ""}
											</span>
										</li>
									))}
								</ul>
							)}
							{parsed.warnings.length > 0 && (
								<ul className="list-disc pl-4 text-xs text-badge-warning-soft-text">
									{parsed.warnings.map((w) => (
										<li key={w}>{w}</li>
									))}
								</ul>
							)}
						</div>
					)}
				</DialogBody>
				<DialogFooter>
					<OrenButton variant="secondary" onClick={() => setOpen(false)}>
						Cancel
					</OrenButton>
					<OrenButton onClick={handleApply} disabled={applicableItems.length === 0} data-testid="csv-import-apply">
						Apply to Form
					</OrenButton>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
