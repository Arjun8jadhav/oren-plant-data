import { AlertTriangle, CheckCircle2, Clock, Copy, Save, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

import { AppLayout } from "@/components/layout/AppLayout";
import { CsvImportDialog } from "@/components/submissions/CsvImportDialog";
import { FlagsAlert } from "@/components/submissions/FlagsAlert";
import { SubmissionStatusBadge } from "@/components/submissions/SubmissionStatusBadge";
import { SubmissionTimeline } from "@/components/submissions/SubmissionTimeline";
import { OrenButton } from "@/components/ui/OrenButton";
import { OrenInput } from "@/components/ui/OrenInput";
import { OrenTextarea } from "@/components/ui/OrenTextarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, EmptyStateDescription, EmptyStateIcon, EmptyStateTitle } from "@/components/ui/empty-state";
import {
	PageHeader,
	PageHeaderActions,
	PageHeaderDescription,
	PageHeaderHeading,
	PageHeaderRow,
} from "@/components/ui/page-header";
import { OrenSelect } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
	allowedUnitsForFactor,
	computeItemEmission,
	computeSubmissionFlags,
	computeSubmissionTotals,
	formatMonthFull,
	kgToTonnes,
} from "@/lib/emissions";
import { EMISSION_FACTORS, type EmissionFactorKey } from "@/lib/factors";
import { formatDateTime, formatNumber } from "@/lib/format";
import { ROLES, hasRole } from "@/lib/roles";
import type { SubmissionItemInput } from "@/lib/schemas/submission";
import { api } from "@/utils/api";

type RowDraft = {
	quantity: string;
	unit: string;
	note: string;
};

type FormMap = Record<EmissionFactorKey, RowDraft>;

const MONTH_OPTIONS = [
	{ value: "1", label: "January" },
	{ value: "2", label: "February" },
	{ value: "3", label: "March" },
	{ value: "4", label: "April" },
	{ value: "5", label: "May" },
	{ value: "6", label: "June" },
	{ value: "7", label: "July" },
	{ value: "8", label: "August" },
	{ value: "9", label: "September" },
	{ value: "10", label: "October" },
	{ value: "11", label: "November" },
	{ value: "12", label: "December" },
];

const YEAR_OPTIONS = [
	{ value: "2025", label: "2025" },
	{ value: "2026", label: "2026" },
	{ value: "2027", label: "2027" },
];

function createEmptyFormMap(): FormMap {
	return Object.fromEntries(EMISSION_FACTORS.map((f) => [f.key, { quantity: "", unit: f.unit, note: "" }])) as FormMap;
}

function itemsToFormMap(
	items: { factorKey: EmissionFactorKey; quantity: number; unit: string; note?: string | null }[],
): FormMap {
	const map = createEmptyFormMap();
	for (const item of items) {
		map[item.factorKey] = {
			quantity: item.quantity === 0 ? "" : String(item.quantity),
			unit: item.unit,
			note: item.note ?? "",
		};
	}
	return map;
}

export default function ReportingPage() {
	const router = useRouter();
	const utils = api.useContext();
	const me = api.session.me.useQuery();
	const plantsQuery = api.plant.list.useQuery({});
	const usersQuery = api.session.users.useQuery();

	const [selectedPlantId, setSelectedPlantId] = useState<string>("");
	const [year, setYear] = useState<number>(2026);
	const [month, setMonth] = useState<number>(10);
	const [formMap, setFormMap] = useState<FormMap>(createEmptyFormMap);
	const [ownerNote, setOwnerNote] = useState("");

	// Sync URL query params if provided
	useEffect(() => {
		if (!router.isReady) {
			return;
		}
		if (typeof router.query.plantId === "string" && router.query.plantId) {
			setSelectedPlantId(router.query.plantId);
		}
		if (typeof router.query.year === "string") {
			const parsedYear = Number(router.query.year);
			if (parsedYear >= 2020 && parsedYear <= 2100) {
				setYear(parsedYear);
			}
		}
		if (typeof router.query.month === "string") {
			const parsedMonth = Number(router.query.month);
			if (parsedMonth >= 1 && parsedMonth <= 12) {
				setMonth(parsedMonth);
			}
		}
	}, [router.isReady, router.query.plantId, router.query.year, router.query.month]);

	// Default plant selection based on current user's assigned plants
	const ownedPlantCodes = useMemo(() => {
		if (!me.data || !usersQuery.data) {
			return new Set<string>();
		}
		const full = usersQuery.data.find((u) => u.id === me.data?.id);
		return new Set(full?.plants.map((p) => p.code) ?? []);
	}, [me.data, usersQuery.data]);

	useEffect(() => {
		if (!plantsQuery.data || plantsQuery.data.length === 0) {
			return;
		}
		const existsInList = plantsQuery.data.some((p) => p.id === selectedPlantId);
		if (selectedPlantId && existsInList) {
			return;
		}
		const owned = plantsQuery.data.find((p) => ownedPlantCodes.has(p.code));
		setSelectedPlantId(owned?.id ?? plantsQuery.data[0].id);
	}, [plantsQuery.data, ownedPlantCodes, selectedPlantId]);

	const selectedPlant = useMemo(
		() => plantsQuery.data?.find((p) => p.id === selectedPlantId) ?? null,
		[plantsQuery.data, selectedPlantId],
	);

	const submissionQuery = api.submission.byPlantMonth.useQuery(
		{ plantId: selectedPlantId, year, month },
		{ enabled: Boolean(selectedPlantId) },
	);

	const prevMonth = month === 1 ? 12 : month - 1;
	const prevYear = month === 1 ? year - 1 : year;
	const prevSubmissionQuery = api.submission.byPlantMonth.useQuery(
		{ plantId: selectedPlantId, year: prevYear, month: prevMonth },
		{ enabled: Boolean(selectedPlantId) },
	);

	// Hydrate form whenever plant/month/submission changes
	useEffect(() => {
		if (submissionQuery.isLoading) {
			return;
		}
		if (submissionQuery.data) {
			setFormMap(itemsToFormMap(submissionQuery.data.items));
			setOwnerNote(submissionQuery.data.ownerNote ?? "");
		} else {
			setFormMap(createEmptyFormMap());
			setOwnerNote("");
		}
	}, [submissionQuery.data, submissionQuery.isLoading]);

	const isOwnerOfSelectedPlant = useMemo(() => {
		if (!me.data || !selectedPlant) {
			return false;
		}
		return hasRole(me.data, ROLES.DATA_OWNER) && ownedPlantCodes.has(selectedPlant.code);
	}, [me.data, selectedPlant, ownedPlantCodes]);

	const submission = submissionQuery.data ?? null;
	const isLocked = submission ? submission.status === "SUBMITTED" || submission.status === "APPROVED" : false;
	const canEdit = isOwnerOfSelectedPlant && !isLocked;

	const applicableFactors = useMemo(() => {
		if (!selectedPlant) {
			return EMISSION_FACTORS;
		}
		return EMISSION_FACTORS.filter((f) => !(selectedPlant.type === "GRINDING_UNIT" && f.key === "clinker"));
	}, [selectedPlant]);

	const inputItems = useMemo<SubmissionItemInput[]>(() => {
		const list: SubmissionItemInput[] = [];
		for (const factor of applicableFactors) {
			const row = formMap[factor.key];
			const parsed = Number(row.quantity);
			if (row.quantity.trim() !== "" && Number.isFinite(parsed) && parsed >= 0) {
				list.push({
					factorKey: factor.key,
					quantity: parsed,
					unit: row.unit,
					note: row.note.trim() || null,
				});
			}
		}
		return list;
	}, [applicableFactors, formMap]);

	const livePreview = useMemo(() => {
		if (!selectedPlant) {
			return null;
		}
		try {
			const totals = computeSubmissionTotals(inputItems, selectedPlant.type);
			const prev = prevSubmissionQuery.data
				? {
						year: prevSubmissionQuery.data.year,
						month: prevSubmissionQuery.data.month,
						scope1KgCo2: prevSubmissionQuery.data.scope1KgCo2,
						scope2KgCo2: prevSubmissionQuery.data.scope2KgCo2,
						items: prevSubmissionQuery.data.items.map((i) => ({
							factorKey: i.factorKey,
							normalizedQuantity: i.normalizedQuantity,
						})),
					}
				: null;
			const flags = computeSubmissionFlags({
				plantType: selectedPlant.type,
				cementCapacityTpa: selectedPlant.cementCapacityTpa,
				version:
					submission?.status === "CHANGES_REQUESTED" ? (submission.version ?? 1) + 1 : (submission?.version ?? 1),
				totals,
				previous: prev,
			});
			return { totals, flags };
		} catch {
			return null;
		}
	}, [selectedPlant, inputItems, prevSubmissionQuery.data, submission]);

	const invalidateAll = async () => {
		await Promise.all([
			utils.submission.byPlantMonth.invalidate({ plantId: selectedPlantId, year, month }),
			utils.submission.list.invalidate(),
			utils.dashboard.summary.invalidate(),
		]);
	};

	const saveDraftMutation = api.submission.saveDraft.useMutation({
		onSuccess: async () => {
			await invalidateAll();
			toast.success("Draft saved.");
		},
		onError: (err) => toast.error(err.message || "Could not save draft."),
	});

	const submitMutation = api.submission.submit.useMutation({
		onSuccess: async (saved) => {
			await invalidateAll();
			toast.success(saved.version > 1 ? "Resubmitted for review." : "Submitted for review.");
		},
		onError: (err) => toast.error(err.message || "Could not submit month."),
	});

	function handleCopyPrevious() {
		const prev = prevSubmissionQuery.data;
		if (!prev || prev.items.length === 0) {
			toast.error(`No saved data found for ${formatMonthFull(prevYear, prevMonth)}.`);
			return;
		}
		setFormMap(itemsToFormMap(prev.items));
		toast.success(`Copied quantities from ${formatMonthFull(prevYear, prevMonth)}.`);
	}

	function handleApplyCsv(items: SubmissionItemInput[]) {
		setFormMap((prev) => {
			const next = { ...prev };
			for (const item of items) {
				next[item.factorKey] = {
					quantity: String(item.quantity),
					unit: item.unit,
					note: item.note ?? "",
				};
			}
			return next;
		});
	}

	const plantOptions = useMemo(() => {
		return (plantsQuery.data ?? []).map((p) => ({
			value: p.id,
			label: `${p.code} · ${p.name}${ownedPlantCodes.has(p.code) ? " (Your plant)" : ""}`,
		}));
	}, [plantsQuery.data, ownedPlantCodes]);

	return (
		<AppLayout title="Monthly reporting">
			<PageHeader bordered>
				<PageHeaderRow>
					<div>
						<PageHeaderHeading>Monthly plant reporting</PageHeaderHeading>
						<PageHeaderDescription>
							Enter fuel burned, grid power purchased, and clinker produced for a plant and month.
						</PageHeaderDescription>
					</div>
					{submission && (
						<PageHeaderActions>
							<SubmissionStatusBadge status={submission.status} />
							{submission.version > 1 && <Badge tone="neutral">v{submission.version}</Badge>}
						</PageHeaderActions>
					)}
				</PageHeaderRow>
			</PageHeader>

			{/* Selectors */}
			<div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-4">
				<div className="sm:col-span-2">
					<OrenSelect
						label="Plant"
						options={plantOptions}
						value={selectedPlantId}
						onValueChange={setSelectedPlantId}
						placeholder="Select a plant"
						data-testid="reporting-plant-select"
					/>
				</div>
				<OrenSelect
					label="Month"
					options={MONTH_OPTIONS}
					value={String(month)}
					onValueChange={(val) => setMonth(Number(val))}
					data-testid="reporting-month-select"
				/>
				<OrenSelect
					label="Year"
					options={YEAR_OPTIONS}
					value={String(year)}
					onValueChange={(val) => setYear(Number(val))}
					data-testid="reporting-year-select"
				/>
			</div>

			{plantsQuery.isLoading || submissionQuery.isLoading ? (
				<div className="flex flex-col gap-4" aria-busy>
					<Skeleton className="h-24 w-full" />
					<Skeleton className="h-64 w-full" />
				</div>
			) : !selectedPlant ? (
				<EmptyState>
					<EmptyStateIcon icon={AlertTriangle} />
					<EmptyStateTitle>No plants available</EmptyStateTitle>
					<EmptyStateDescription>Your company has no plants configured yet.</EmptyStateDescription>
				</EmptyState>
			) : (
				<div className="flex flex-col gap-6">
					{/* Status & Feedback Banners */}
					{submission?.status === "CHANGES_REQUESTED" && (
						<div
							className="rounded-lg border border-badge-warning-soft-text/30 bg-badge-warning-soft-bg p-4 text-badge-warning-soft-text"
							data-testid="reporting-returned-banner"
						>
							<div className="flex items-start gap-3">
								<AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
								<div className="flex flex-col gap-1">
									<p className="text-sm font-semibold">
										Changes requested by {submission.reviewedByName ?? "Reviewer"}
										{submission.reviewedAt ? ` on ${formatDateTime(submission.reviewedAt)}` : ""}
									</p>
									<p className="text-sm">{submission.reviewComment}</p>
								</div>
							</div>
						</div>
					)}

					{submission?.status === "SUBMITTED" && (
						<div className="flex items-center justify-between gap-4 rounded-lg border border-badge-info-soft-text/25 bg-badge-info-soft-bg p-4 text-badge-info-soft-text">
							<div className="flex items-center gap-3">
								<Clock className="size-5 shrink-0" aria-hidden />
								<div>
									<p className="text-sm font-semibold">Waiting for review</p>
									<p className="text-xs">
										Submitted by {submission.submittedByName ?? "Data owner"}
										{submission.submittedAt ? ` on ${formatDateTime(submission.submittedAt)}` : ""}. Editing is locked
										until reviewed.
									</p>
								</div>
							</div>
							<Link href={`/submissions/${submission.id}`} className="text-sm font-medium underline">
								View audit sheet
							</Link>
						</div>
					)}

					{submission?.status === "APPROVED" && (
						<div className="flex items-center justify-between gap-4 rounded-lg border border-badge-success-soft-text/25 bg-badge-success-soft-bg p-4 text-badge-success-soft-text">
							<div className="flex items-center gap-3">
								<CheckCircle2 className="size-5 shrink-0" aria-hidden />
								<div>
									<p className="text-sm font-semibold">Approved for board reporting</p>
									<p className="text-xs">
										Approved by {submission.reviewedByName ?? "Reviewer"}
										{submission.approvedAt ? ` on ${formatDateTime(submission.approvedAt)}` : ""}. Locked for audit
										integrity.
									</p>
								</div>
							</div>
							<Link href={`/submissions/${submission.id}`} className="text-sm font-medium underline">
								View audit sheet
							</Link>
						</div>
					)}

					{!isOwnerOfSelectedPlant && (
						<div className="rounded-lg border border-border-default bg-surface-muted px-4 py-3 text-sm text-text-secondary">
							You are viewing <span className="font-medium text-text-primary">{selectedPlant.name}</span> in read-only
							mode. Switch to this plant&apos;s assigned data owner in the top bar to edit or submit.
						</div>
					)}

					{/* Live Summary Cards */}
					<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
						<Card>
							<CardContent className="py-4">
								<p className="text-xs font-medium text-text-secondary">Scope 1 (Direct fuels &amp; clinker)</p>
								<p className="mt-1 text-2xl font-semibold text-text-primary" data-testid="reporting-scope1">
									{formatNumber(kgToTonnes(livePreview?.totals.scope1KgCo2 ?? 0), 1)} tCO₂
								</p>
							</CardContent>
						</Card>
						<Card>
							<CardContent className="py-4">
								<p className="text-xs font-medium text-text-secondary">Scope 2 (Grid electricity)</p>
								<p className="mt-1 text-2xl font-semibold text-text-primary" data-testid="reporting-scope2">
									{formatNumber(kgToTonnes(livePreview?.totals.scope2KgCo2 ?? 0), 1)} tCO₂
								</p>
							</CardContent>
						</Card>
						<Card>
							<CardContent className="py-4">
								<p className="text-xs font-medium text-text-secondary">Total monthly CO₂</p>
								<p className="mt-1 text-2xl font-semibold text-text-primary" data-testid="reporting-total">
									{formatNumber(kgToTonnes(livePreview?.totals.totalKgCo2 ?? 0), 1)} tCO₂
								</p>
							</CardContent>
						</Card>
					</div>

					{livePreview && <FlagsAlert flags={livePreview.flags} />}

					{/* Activity Data Entry Card */}
					<Card>
						<CardHeader>
							<div>
								<CardTitle>
									{selectedPlant.code} · {formatMonthFull(year, month)}
								</CardTitle>
								{selectedPlant.type === "GRINDING_UNIT" && (
									<p className="mt-0.5 text-xs text-text-secondary">
										Grinding unit — clinker calcination does not apply.
									</p>
								)}
							</div>
							{canEdit && (
								<div className="flex flex-wrap items-center gap-2">
									<OrenButton
										variant="secondary"
										size="sm"
										leftIcon={<Copy />}
										onClick={handleCopyPrevious}
										disabled={!prevSubmissionQuery.data}
										data-testid="reporting-copy-prev"
									>
										Copy {formatMonthFull(prevYear, prevMonth).split(" ")[0]}
									</OrenButton>
									<CsvImportDialog plantType={selectedPlant.type} onApply={handleApplyCsv} />
								</div>
							)}
						</CardHeader>
						<div className="overflow-x-auto">
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>Item</TableHead>
										<TableHead>Scope</TableHead>
										<TableHead>Quantity</TableHead>
										<TableHead>Unit</TableHead>
										<TableHead>Note / bill ref</TableHead>
										<TableHead align="right">Calculated CO₂</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{applicableFactors.map((factor) => {
										const row = formMap[factor.key];
										const unitOptions = allowedUnitsForFactor(factor.key).map((u) => ({ value: u, label: u }));
										const qtyNum = Number(row.quantity);
										let rowCo2Tonnes = 0;
										if (row.quantity.trim() !== "" && Number.isFinite(qtyNum) && qtyNum >= 0) {
											try {
												rowCo2Tonnes = kgToTonnes(
													computeItemEmission({
														factorKey: factor.key,
														quantity: qtyNum,
														unit: row.unit,
													}).co2Kg,
												);
											} catch {
												rowCo2Tonnes = 0;
											}
										}
										return (
											<TableRow key={factor.key} data-testid={`reporting-row-${factor.key}`}>
												<TableCell className="font-medium">
													<div>{factor.label}</div>
													<div className="text-xs font-normal text-text-secondary">
														{formatNumber(factor.kgCo2PerUnit, 2)} kg CO₂ / {factor.unit}
													</div>
												</TableCell>
												<TableCell>
													<Badge tone={factor.scope === 1 ? "info" : "neutral"}>Scope {factor.scope}</Badge>
												</TableCell>
												<TableCell className="min-w-36">
													<OrenInput
														type="number"
														step="any"
														min="0"
														placeholder="0"
														disabled={!canEdit}
														value={row.quantity}
														onChange={(e) =>
															setFormMap((prev) => ({
																...prev,
																[factor.key]: { ...prev[factor.key], quantity: e.target.value },
															}))
														}
														data-testid={`input-qty-${factor.key}`}
													/>
												</TableCell>
												<TableCell className="min-w-28">
													<OrenSelect
														options={unitOptions}
														value={row.unit}
														disabled={!canEdit}
														onValueChange={(val) =>
															setFormMap((prev) => ({
																...prev,
																[factor.key]: { ...prev[factor.key], unit: val },
															}))
														}
														data-testid={`input-unit-${factor.key}`}
													/>
												</TableCell>
												<TableCell className="min-w-44">
													<OrenInput
														placeholder="Optional note"
														disabled={!canEdit}
														value={row.note}
														onChange={(e) =>
															setFormMap((prev) => ({
																...prev,
																[factor.key]: { ...prev[factor.key], note: e.target.value },
															}))
														}
														data-testid={`input-note-${factor.key}`}
													/>
												</TableCell>
												<TableCell align="right" className="font-medium">
													{formatNumber(rowCo2Tonnes, 1)} tCO₂
												</TableCell>
											</TableRow>
										);
									})}
								</TableBody>
							</Table>
						</div>

						<CardContent className="flex flex-col gap-4 border-t border-border-default">
							<OrenTextarea
								label="Note for reviewer"
								placeholder="Optional context (e.g., kiln maintenance, DG set usage, or explanation for any variance)"
								rows={2}
								disabled={!canEdit}
								value={ownerNote}
								onChange={(e) => setOwnerNote(e.target.value)}
								data-testid="reporting-owner-note"
							/>

							{canEdit && (
								<div className="flex flex-wrap items-center justify-end gap-3">
									<OrenButton
										variant="secondary"
										leftIcon={<Save />}
										isLoading={saveDraftMutation.isLoading}
										loadingText="Saving"
										onClick={() =>
											saveDraftMutation.mutate({
												plantId: selectedPlant.id,
												year,
												month,
												ownerNote,
												items: inputItems,
											})
										}
										data-testid="reporting-save-draft"
									>
										Save Draft
									</OrenButton>
									<OrenButton
										leftIcon={<Send />}
										isLoading={submitMutation.isLoading}
										loadingText="Submitting"
										onClick={() =>
											submitMutation.mutate({
												plantId: selectedPlant.id,
												year,
												month,
												ownerNote,
												items: inputItems,
											})
										}
										data-testid="reporting-submit"
									>
										{submission?.status === "CHANGES_REQUESTED" ? "Resubmit for Review" : "Submit for Review"}
									</OrenButton>
								</div>
							)}
						</CardContent>
					</Card>

					{submission && (
						<Card>
							<CardHeader>
								<CardTitle>Submission history</CardTitle>
							</CardHeader>
							<CardContent>
								<SubmissionTimeline events={submission.events} />
							</CardContent>
						</Card>
					)}
				</div>
			)}
		</AppLayout>
	);
}
