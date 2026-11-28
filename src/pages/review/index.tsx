import { AlertTriangle, CheckSquare } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useMemo, useState } from "react";

import { AppLayout } from "@/components/layout/AppLayout";
import { SubmissionStatusBadge } from "@/components/submissions/SubmissionStatusBadge";
import { OrenButton } from "@/components/ui/OrenButton";
import { Badge } from "@/components/ui/badge";
import {
	EmptyState,
	EmptyStateActions,
	EmptyStateDescription,
	EmptyStateIcon,
	EmptyStateTitle,
} from "@/components/ui/empty-state";
import { PageHeader, PageHeaderDescription, PageHeaderHeading } from "@/components/ui/page-header";
import {
	Table,
	TableBody,
	TableCell,
	TableFullRow,
	TableHead,
	TableHeader,
	TableLoadingRows,
	TableRow,
} from "@/components/ui/table";
import { formatMonthShort, kgToTonnes } from "@/lib/emissions";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { SubmissionStatusValue } from "@/lib/schemas/submission";
import { cn } from "@/lib/utils";
import { api } from "@/utils/api";

type FilterTab = "SUBMITTED" | "CHANGES_REQUESTED" | "APPROVED" | "ALL";

const TABS: { key: FilterTab; label: string }[] = [
	{ key: "SUBMITTED", label: "Awaiting review" },
	{ key: "CHANGES_REQUESTED", label: "Changes requested" },
	{ key: "APPROVED", label: "Approved" },
	{ key: "ALL", label: "All submissions" },
];

const COLUMNS = 8;

export default function ReviewQueuePage() {
	const router = useRouter();
	const [activeTab, setActiveTab] = useState<FilterTab>("SUBMITTED");

	const allSubmissions = api.submission.list.useQuery({});

	const counts = useMemo(() => {
		const rows = allSubmissions.data ?? [];
		const byStatus: Record<SubmissionStatusValue, number> = {
			DRAFT: 0,
			SUBMITTED: 0,
			CHANGES_REQUESTED: 0,
			APPROVED: 0,
		};
		let flaggedPending = 0;
		for (const row of rows) {
			byStatus[row.status]++;
			if (row.status === "SUBMITTED" && row.flags.some((f) => f.severity === "warning")) {
				flaggedPending++;
			}
		}
		return { byStatus, flaggedPending, total: rows.length };
	}, [allSubmissions.data]);

	const visibleRows = useMemo(() => {
		const rows = allSubmissions.data ?? [];
		const filtered = activeTab === "ALL" ? rows : rows.filter((r) => r.status === activeTab);
		// Put flagged items first in "Awaiting review" so reviewers focus on numbers that need a look
		if (activeTab === "SUBMITTED") {
			return [...filtered].sort((a, b) => {
				const aWarn = a.flags.filter((f) => f.severity === "warning").length;
				const bWarn = b.flags.filter((f) => f.severity === "warning").length;
				if (aWarn !== bWarn) {
					return bWarn - aWarn;
				}
				return a.plant.code.localeCompare(b.plant.code);
			});
		}
		return filtered;
	}, [allSubmissions.data, activeTab]);

	return (
		<AppLayout title="Review queue">
			<PageHeader bordered>
				<PageHeaderHeading>Review queue</PageHeaderHeading>
				<PageHeaderDescription>
					Check submitted plant months, inspect flagged variances, and approve or send back with a comment.
				</PageHeaderDescription>
			</PageHeader>

			{/* Filter Tabs */}
			<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
				<div className="flex flex-wrap gap-2" role="tablist">
					{TABS.map((tab) => {
						const count = tab.key === "ALL" ? counts.total : counts.byStatus[tab.key];
						const active = activeTab === tab.key;
						return (
							<button
								key={tab.key}
								type="button"
								role="tab"
								aria-selected={active}
								onClick={() => setActiveTab(tab.key)}
								data-testid={`review-tab-${tab.key}`}
								className={cn(
									"inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
									active
										? "border-border-focus bg-surface-brand/10 text-text-primary"
										: "border-border-default bg-surface-card text-text-secondary hover:bg-surface-hover",
								)}
							>
								<span>{tab.label}</span>
								<Badge tone={tab.key === "SUBMITTED" && count > 0 ? "info" : "neutral"}>{count}</Badge>
							</button>
						);
					})}
				</div>

				{activeTab === "SUBMITTED" && counts.flaggedPending > 0 && (
					<Badge tone="warning" data-testid="review-flagged-summary">
						<AlertTriangle className="size-3.5" aria-hidden />
						{counts.flaggedPending} flagged to check first
					</Badge>
				)}
			</div>

			<Table>
				<TableHeader>
					<TableRow>
						<TableHead>Plant</TableHead>
						<TableHead>Month</TableHead>
						<TableHead>Status</TableHead>
						<TableHead>Checks</TableHead>
						<TableHead align="right">Scope 1 (tCO₂)</TableHead>
						<TableHead align="right">Scope 2 (tCO₂)</TableHead>
						<TableHead>Submitted</TableHead>
						<TableHead align="right">Action</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{allSubmissions.isLoading && <TableLoadingRows columns={COLUMNS} />}

					{allSubmissions.isError && (
						<TableFullRow columns={COLUMNS}>
							<EmptyState>
								<EmptyStateIcon icon={AlertTriangle} />
								<EmptyStateTitle>Could not load submissions</EmptyStateTitle>
								<EmptyStateDescription>Check your connection, then try again.</EmptyStateDescription>
								<EmptyStateActions>
									<OrenButton onClick={() => void allSubmissions.refetch()}>Try Again</OrenButton>
								</EmptyStateActions>
							</EmptyState>
						</TableFullRow>
					)}

					{allSubmissions.isSuccess && visibleRows.length === 0 && (
						<TableFullRow columns={COLUMNS}>
							<EmptyState>
								<EmptyStateIcon icon={CheckSquare} />
								<EmptyStateTitle>Nothing here right now</EmptyStateTitle>
								<EmptyStateDescription>
									{activeTab === "SUBMITTED"
										? "All submitted plant months have been reviewed."
										: "No submissions match this filter."}
								</EmptyStateDescription>
							</EmptyState>
						</TableFullRow>
					)}

					{visibleRows.map((row) => {
						const warnings = row.flags.filter((f) => f.severity === "warning");
						return (
							<TableRow
								key={row.id}
								interactive
								onClick={() => void router.push(`/submissions/${row.id}`)}
								data-testid={`review-row-${row.plant.code}-${row.year}-${row.month}`}
							>
								<TableCell className="font-medium">
									<div>
										{row.plant.code} · {row.plant.name}
									</div>
									{row.version > 1 && <span className="text-xs text-text-secondary">Resubmission v{row.version}</span>}
								</TableCell>
								<TableCell>{formatMonthShort(row.year, row.month)}</TableCell>
								<TableCell>
									<SubmissionStatusBadge status={row.status} />
								</TableCell>
								<TableCell>
									{warnings.length > 0 ? (
										<Badge tone="warning">
											<AlertTriangle className="size-3" aria-hidden />
											{warnings.length} {warnings.length === 1 ? "flag" : "flags"}
										</Badge>
									) : (
										<Badge tone="success">Clean</Badge>
									)}
								</TableCell>
								<TableCell align="right">{formatNumber(kgToTonnes(row.scope1KgCo2), 1)}</TableCell>
								<TableCell align="right">{formatNumber(kgToTonnes(row.scope2KgCo2), 1)}</TableCell>
								<TableCell className="text-xs text-text-secondary">
									{row.submittedByName ? (
										<>
											<div>{row.submittedByName}</div>
											{row.submittedAt && <div>{formatDateTime(row.submittedAt)}</div>}
										</>
									) : (
										"—"
									)}
								</TableCell>
								<TableCell align="right" onClick={(e) => e.stopPropagation()}>
									<Link
										href={`/submissions/${row.id}`}
										className="text-sm font-medium text-text-link hover:text-text-link-hover"
									>
										{row.canReview ? "Review" : "Inspect"}
									</Link>
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
		</AppLayout>
	);
}
