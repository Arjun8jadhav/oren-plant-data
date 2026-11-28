import { AlertTriangle, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { AppLayout } from "@/components/layout/AppLayout";
import { PlantTypeBadge } from "@/components/plants/PlantTypeBadge";
import { SubmissionStatusBadge } from "@/components/submissions/SubmissionStatusBadge";
import { OrenButton } from "@/components/ui/OrenButton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	EmptyState,
	EmptyStateActions,
	EmptyStateDescription,
	EmptyStateIcon,
	EmptyStateTitle,
} from "@/components/ui/empty-state";
import { PageHeader, PageHeaderDescription, PageHeaderHeading } from "@/components/ui/page-header";
import { OrenSelect } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMonthShort, kgToTonnes } from "@/lib/emissions";
import { formatNumber } from "@/lib/format";
import type { QuarterValue } from "@/lib/schemas/submission";
import { api } from "@/utils/api";

const QUARTER_OPTIONS: { value: QuarterValue; label: string }[] = [
	{ value: "ALL", label: "Full year (Jan–Dec)" },
	{ value: "Q4", label: "Q4 (Oct–Dec)" },
	{ value: "Q3", label: "Q3 (Jul–Sep)" },
	{ value: "Q2", label: "Q2 (Apr–Jun)" },
	{ value: "Q1", label: "Q1 (Jan–Mar)" },
];

const YEAR_OPTIONS = [
	{ value: "2025", label: "2025" },
	{ value: "2026", label: "2026" },
];

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function DashboardPage() {
	const [year, setYear] = useState(2026);
	const [quarter, setQuarter] = useState<QuarterValue>("Q4");

	const summaryQuery = api.dashboard.summary.useQuery({ year, quarter });
	const data = summaryQuery.data;

	return (
		<AppLayout title="Company CO2">
			<PageHeader bordered>
				<PageHeaderHeading>Company CO₂ &amp; reporting status</PageHeaderHeading>
				<PageHeaderDescription>
					Board-ready approved emissions by plant, with Scope 1 and Scope 2 reported separately.
				</PageHeaderDescription>
			</PageHeader>

			{/* Period Controls */}
			<div className="mb-6 flex flex-wrap items-end justify-between gap-4">
				<div className="flex flex-wrap gap-4">
					<div className="w-48">
						<OrenSelect
							label="Period"
							options={QUARTER_OPTIONS}
							value={quarter}
							onValueChange={(v) => setQuarter(v as QuarterValue)}
							data-testid="dashboard-quarter"
						/>
					</div>
					<div className="w-28">
						<OrenSelect
							label="Year"
							options={YEAR_OPTIONS}
							value={String(year)}
							onValueChange={(v) => setYear(Number(v))}
							data-testid="dashboard-year"
						/>
					</div>
				</div>

				<div className="flex items-center gap-2 rounded-lg border border-badge-success-soft-text/25 bg-badge-success-soft-bg px-3 py-2 text-xs font-medium text-badge-success-soft-text">
					<ShieldCheck className="size-4 shrink-0" aria-hidden />
					<span>Totals below count approved months only — unapproved data is excluded.</span>
				</div>
			</div>

			{summaryQuery.isLoading ? (
				<div className="flex flex-col gap-4" aria-busy>
					<div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
						<Skeleton className="h-24 w-full" />
						<Skeleton className="h-24 w-full" />
						<Skeleton className="h-24 w-full" />
						<Skeleton className="h-24 w-full" />
					</div>
					<Skeleton className="h-72 w-full" />
				</div>
			) : summaryQuery.isError || !data ? (
				<EmptyState>
					<EmptyStateIcon icon={AlertTriangle} />
					<EmptyStateTitle>Could not load company dashboard</EmptyStateTitle>
					<EmptyStateDescription>Check your connection, then try again.</EmptyStateDescription>
					<EmptyStateActions>
						<OrenButton onClick={() => void summaryQuery.refetch()}>Try Again</OrenButton>
					</EmptyStateActions>
				</EmptyState>
			) : (
				<div className="flex flex-col gap-6">
					{/* Company KPIs */}
					<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
						<Card>
							<CardContent className="py-4">
								<p className="text-xs font-medium text-text-secondary">Approved Scope 1 (Direct)</p>
								<p className="mt-1 text-2xl font-semibold text-text-primary" data-testid="dash-scope1">
									{formatNumber(kgToTonnes(data.companyTotals.approvedScope1KgCo2), 1)} tCO₂
								</p>
							</CardContent>
						</Card>
						<Card>
							<CardContent className="py-4">
								<p className="text-xs font-medium text-text-secondary">Approved Scope 2 (Power)</p>
								<p className="mt-1 text-2xl font-semibold text-text-primary" data-testid="dash-scope2">
									{formatNumber(kgToTonnes(data.companyTotals.approvedScope2KgCo2), 1)} tCO₂
								</p>
							</CardContent>
						</Card>
						<Card>
							<CardContent className="py-4">
								<p className="text-xs font-medium text-text-secondary">Approved Total CO₂</p>
								<p className="mt-1 text-2xl font-semibold text-text-primary" data-testid="dash-total">
									{formatNumber(kgToTonnes(data.companyTotals.approvedTotalKgCo2), 1)} tCO₂
								</p>
							</CardContent>
						</Card>
						<Card>
							<CardContent className="py-4">
								<p className="text-xs font-medium text-text-secondary">Period readiness</p>
								<p className="mt-1 text-2xl font-semibold text-text-primary" data-testid="dash-readiness">
									{data.companyTotals.approvedSubmissionsCount} / {data.companyTotals.expectedSubmissionsCount}
								</p>
								<p className="mt-0.5 text-xs text-text-secondary">
									{data.companyTotals.awaitingReviewCount} awaiting review · {data.companyTotals.changesRequestedCount}{" "}
									returned · {data.companyTotals.missingCount} missing
								</p>
							</CardContent>
						</Card>
					</div>

					{/* Plant-by-Plant Matrix */}
					<Card>
						<CardHeader>
							<CardTitle>Plant-by-plant CO₂ &amp; monthly status</CardTitle>
						</CardHeader>
						<div className="overflow-x-auto">
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>Plant</TableHead>
										<TableHead>Type</TableHead>
										<TableHead align="right">Approved Scope 1</TableHead>
										<TableHead align="right">Approved Scope 2</TableHead>
										<TableHead align="right">Approved Total</TableHead>
										{data.monthsIncluded.map((m) => (
											<TableHead key={m}>{MONTH_SHORT[m - 1]}</TableHead>
										))}
									</TableRow>
								</TableHeader>
								<TableBody>
									{data.plants.map((row) => (
										<TableRow key={row.plant.id} data-testid={`dash-plant-${row.plant.code}`}>
											<TableCell className="font-medium">
												<Link href={`/plants/${row.plant.id}`} className="hover:underline">
													{row.plant.code} · {row.plant.name}
												</Link>
											</TableCell>
											<TableCell>
												<PlantTypeBadge type={row.plant.type} />
											</TableCell>
											<TableCell align="right">{formatNumber(kgToTonnes(row.approvedScope1KgCo2), 1)} t</TableCell>
											<TableCell align="right">{formatNumber(kgToTonnes(row.approvedScope2KgCo2), 1)} t</TableCell>
											<TableCell align="right" className="font-semibold">
												{formatNumber(kgToTonnes(row.approvedTotalKgCo2), 1)} t
											</TableCell>
											{row.months.map((cell) => (
												<TableCell key={cell.month}>
													{cell.submissionId ? (
														<Link
															href={`/submissions/${cell.submissionId}`}
															title={`${row.plant.code} ${formatMonthShort(year, cell.month)}`}
														>
															<SubmissionStatusBadge status={cell.status} />
														</Link>
													) : (
														<Link
															href={`/reporting?plantId=${row.plant.id}&year=${year}&month=${cell.month}`}
															title={`Start ${row.plant.code} ${formatMonthShort(year, cell.month)}`}
														>
															<SubmissionStatusBadge status={null} />
														</Link>
													)}
												</TableCell>
											))}
										</TableRow>
									))}
								</TableBody>
							</Table>
						</div>
					</Card>
				</div>
			)}
		</AppLayout>
	);
}
