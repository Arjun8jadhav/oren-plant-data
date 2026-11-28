import { AlertTriangle, ArrowLeft, CheckCircle2, RotateCcw, SearchX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import toast from "react-hot-toast";

import { AppLayout } from "@/components/layout/AppLayout";
import { FlagsAlert } from "@/components/submissions/FlagsAlert";
import { SubmissionStatusBadge } from "@/components/submissions/SubmissionStatusBadge";
import { SubmissionTimeline } from "@/components/submissions/SubmissionTimeline";
import { OrenButton } from "@/components/ui/OrenButton";
import { OrenTextarea } from "@/components/ui/OrenTextarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	EmptyState,
	EmptyStateActions,
	EmptyStateDescription,
	EmptyStateIcon,
	EmptyStateTitle,
} from "@/components/ui/empty-state";
import {
	PageHeader,
	PageHeaderActions,
	PageHeaderDescription,
	PageHeaderHeading,
	PageHeaderRow,
} from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FACTOR_BY_KEY, formatMonthFull, formatMonthShort, kgToTonnes } from "@/lib/emissions";
import { formatDateTime, formatNumber } from "@/lib/format";
import { ROLES, hasRole } from "@/lib/roles";
import { PLANT_TYPE_LABELS } from "@/lib/schemas/plant";
import { api } from "@/utils/api";

export default function SubmissionDetailPage() {
	const router = useRouter();
	const utils = api.useContext();
	const id = typeof router.query.id === "string" ? router.query.id : "";
	const me = api.session.me.useQuery();
	const subQuery = api.submission.byId.useQuery({ id }, { enabled: id !== "", retry: false });

	const [comment, setComment] = useState("");
	const [commentError, setCommentError] = useState<string | undefined>();

	const reviewMutation = api.submission.review.useMutation({
		onSuccess: async (updated) => {
			await Promise.all([
				utils.submission.byId.invalidate({ id: updated.id }),
				utils.submission.list.invalidate(),
				utils.dashboard.summary.invalidate(),
			]);
			toast.success(updated.status === "APPROVED" ? "Submission approved." : "Sent back to plant data owner.");
			setComment("");
			setCommentError(undefined);
		},
		onError: (err) => toast.error(err.message || "Could not complete review."),
	});

	if (subQuery.isError && subQuery.error.data?.code === "NOT_FOUND") {
		return (
			<AppLayout title="Submission">
				<EmptyState>
					<EmptyStateIcon icon={SearchX} />
					<EmptyStateTitle>Submission not found</EmptyStateTitle>
					<EmptyStateDescription>It may belong to another company or does not exist.</EmptyStateDescription>
					<EmptyStateActions>
						<OrenButton variant="secondary" onClick={() => void router.push("/review")}>
							Back to Review Queue
						</OrenButton>
					</EmptyStateActions>
				</EmptyState>
			</AppLayout>
		);
	}

	if (subQuery.isError) {
		return (
			<AppLayout title="Submission">
				<EmptyState>
					<EmptyStateIcon icon={AlertTriangle} />
					<EmptyStateTitle>Could not load submission</EmptyStateTitle>
					<EmptyStateDescription>Check your connection, then try again.</EmptyStateDescription>
					<EmptyStateActions>
						<OrenButton onClick={() => void subQuery.refetch()}>Try Again</OrenButton>
					</EmptyStateActions>
				</EmptyState>
			</AppLayout>
		);
	}

	if (!subQuery.data) {
		return (
			<AppLayout title="Submission">
				<div className="flex flex-col gap-4" aria-busy>
					<Skeleton className="h-8 w-72" />
					<Skeleton className="h-32 w-full" />
					<Skeleton className="h-64 w-full" />
				</div>
			</AppLayout>
		);
	}

	const sub = subQuery.data;
	const isReviewerRole = me.data ? hasRole(me.data, ROLES.REVIEWER) : false;

	function handleApprove() {
		setCommentError(undefined);
		reviewMutation.mutate({ submissionId: sub.id, decision: "APPROVE", comment: comment.trim() || undefined });
	}

	function handleReturn() {
		if (comment.trim().length < 3) {
			setCommentError("Add a comment explaining what needs to be checked or corrected.");
			return;
		}
		setCommentError(undefined);
		reviewMutation.mutate({ submissionId: sub.id, decision: "RETURN", comment: comment.trim() });
	}

	const momDeltaPct =
		sub.previousApproved && sub.previousApproved.totalKgCo2 > 0
			? ((sub.totalKgCo2 - sub.previousApproved.totalKgCo2) / sub.previousApproved.totalKgCo2) * 100
			: null;

	return (
		<AppLayout title={`${sub.plant.code} · ${formatMonthShort(sub.year, sub.month)}`}>
			<div className="mb-4 flex flex-wrap items-center gap-4">
				<Link
					href="/review"
					className="inline-flex items-center gap-1.5 text-sm text-text-link hover:text-text-link-hover"
				>
					<ArrowLeft className="size-4" aria-hidden />
					Review queue
				</Link>
				{sub.canEdit && (
					<Link
						href={`/reporting?plantId=${sub.plantId}&year=${sub.year}&month=${sub.month}`}
						className="text-sm font-medium text-text-link hover:text-text-link-hover"
					>
						Open in reporting form
					</Link>
				)}
			</div>

			<PageHeader bordered>
				<PageHeaderRow>
					<div>
						<PageHeaderHeading>
							{sub.plant.code} · {sub.plant.name}
						</PageHeaderHeading>
						<PageHeaderDescription>
							{formatMonthFull(sub.year, sub.month)} · {PLANT_TYPE_LABELS[sub.plant.type]} · {sub.plant.town},{" "}
							{sub.plant.state}
						</PageHeaderDescription>
					</div>
					<PageHeaderActions>
						<SubmissionStatusBadge status={sub.status} />
						{sub.version > 1 && <Badge tone="neutral">v{sub.version}</Badge>}
					</PageHeaderActions>
				</PageHeaderRow>
			</PageHeader>

			<div className="flex flex-col gap-6">
				<FlagsAlert flags={sub.flags} />

				{/* KPI Summary */}
				<div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
					<Card>
						<CardContent className="py-4">
							<p className="text-xs font-medium text-text-secondary">Scope 1 (Direct)</p>
							<p className="mt-1 text-2xl font-semibold text-text-primary" data-testid="detail-scope1">
								{formatNumber(kgToTonnes(sub.scope1KgCo2), 1)} tCO₂
							</p>
						</CardContent>
					</Card>
					<Card>
						<CardContent className="py-4">
							<p className="text-xs font-medium text-text-secondary">Scope 2 (Grid power)</p>
							<p className="mt-1 text-2xl font-semibold text-text-primary" data-testid="detail-scope2">
								{formatNumber(kgToTonnes(sub.scope2KgCo2), 1)} tCO₂
							</p>
						</CardContent>
					</Card>
					<Card>
						<CardContent className="py-4">
							<p className="text-xs font-medium text-text-secondary">Total CO₂</p>
							<p className="mt-1 text-2xl font-semibold text-text-primary" data-testid="detail-total">
								{formatNumber(kgToTonnes(sub.totalKgCo2), 1)} tCO₂
							</p>
						</CardContent>
					</Card>
					<Card>
						<CardContent className="py-4">
							<p className="text-xs font-medium text-text-secondary">
								{sub.previousApproved
									? `vs ${formatMonthShort(sub.previousApproved.year, sub.previousApproved.month)}`
									: "Prior baseline"}
							</p>
							<p className="mt-1 text-2xl font-semibold text-text-primary">
								{momDeltaPct !== null ? `${momDeltaPct >= 0 ? "+" : ""}${momDeltaPct.toFixed(1)}%` : "—"}
							</p>
						</CardContent>
					</Card>
				</div>

				{/* Reviewer Action Box */}
				{sub.status === "SUBMITTED" && isReviewerRole && (
					<Card data-testid="review-action-card">
						<CardHeader>
							<CardTitle>Reviewer decision</CardTitle>
						</CardHeader>
						<CardContent className="flex flex-col gap-4">
							{!sub.canReview ? (
								<p className="text-sm text-text-secondary">
									You are an assigned data owner for this plant (or submitted this month), so another reviewer must
									approve or return it.
								</p>
							) : (
								<>
									<OrenTextarea
										label="Review comment"
										helperText="Optional when approving; required when sending back for corrections."
										placeholder="Add audit notes or explain what needs correction..."
										rows={3}
										value={comment}
										errorMessage={commentError}
										onChange={(e) => {
											setComment(e.target.value);
											if (commentError) {
												setCommentError(undefined);
											}
										}}
										data-testid="review-comment"
									/>
									<div className="flex flex-wrap justify-end gap-3">
										<OrenButton
											variant="secondary"
											leftIcon={<RotateCcw />}
											isLoading={reviewMutation.isLoading}
											onClick={handleReturn}
											data-testid="review-return-btn"
										>
											Send Back with Comment
										</OrenButton>
										<OrenButton
											leftIcon={<CheckCircle2 />}
											isLoading={reviewMutation.isLoading}
											onClick={handleApprove}
											data-testid="review-approve-btn"
										>
											Approve Month
										</OrenButton>
									</div>
								</>
							)}
						</CardContent>
					</Card>
				)}

				{/* Audit Breakdown Table */}
				<Card>
					<CardHeader>
						<div>
							<CardTitle>Audit calculation breakdown</CardTitle>
							<p className="mt-0.5 text-xs text-text-secondary">
								Submitted by {sub.submittedByName ?? "—"}
								{sub.submittedAt ? ` on ${formatDateTime(sub.submittedAt)}` : ""}
								{sub.reviewedByName ? ` · Reviewed by ${sub.reviewedByName}` : ""}
							</p>
						</div>
					</CardHeader>
					<div className="overflow-x-auto">
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Item</TableHead>
									<TableHead>Scope</TableHead>
									<TableHead align="right">Entered</TableHead>
									<TableHead align="right">Normalized</TableHead>
									<TableHead align="right">Factor (kg CO₂/unit)</TableHead>
									<TableHead align="right">CO₂ (tCO₂)</TableHead>
									<TableHead>Note &amp; factor source</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{sub.items.map((item) => {
									const label = FACTOR_BY_KEY[item.factorKey]?.label ?? item.factorKey;
									return (
										<TableRow key={item.id}>
											<TableCell className="font-medium">{label}</TableCell>
											<TableCell>
												<Badge tone={item.scope === 1 ? "info" : "neutral"}>Scope {item.scope}</Badge>
											</TableCell>
											<TableCell align="right">
												{formatNumber(item.quantity, 2)} {item.unit}
											</TableCell>
											<TableCell align="right">
												{formatNumber(item.normalizedQuantity, 2)} {item.factorUnit}
											</TableCell>
											<TableCell align="right">{formatNumber(item.kgCo2PerUnit, 2)}</TableCell>
											<TableCell align="right" className="font-medium">
												{formatNumber(kgToTonnes(item.co2Kg), 1)}
											</TableCell>
											<TableCell className="max-w-sm whitespace-normal text-xs text-text-secondary">
												{item.note && <div className="mb-0.5 font-medium text-text-primary">{item.note}</div>}
												<div>{item.factorSource}</div>
											</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</Table>
					</div>
				</Card>

				{/* Audit Trail */}
				<Card>
					<CardHeader>
						<CardTitle>Audit trail</CardTitle>
					</CardHeader>
					<CardContent>
						<SubmissionTimeline events={sub.events} />
					</CardContent>
				</Card>
			</div>
		</AppLayout>
	);
}
