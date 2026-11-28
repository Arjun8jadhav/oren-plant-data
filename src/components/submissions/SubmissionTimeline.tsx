import { History } from "lucide-react";

import { Badge, type BadgeProps } from "@/components/ui/badge";
import { EmptyState, EmptyStateDescription, EmptyStateIcon, EmptyStateTitle } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/format";
import type { SubmissionEventOutput } from "@/lib/schemas/submission";

const ACTION_CONFIG: Record<string, { label: string; tone: NonNullable<BadgeProps["tone"]> }> = {
	CREATED: { label: "Draft created", tone: "neutral" },
	SAVED: { label: "Draft saved", tone: "neutral" },
	SUBMITTED: { label: "Submitted", tone: "info" },
	RESUBMITTED: { label: "Resubmitted", tone: "info" },
	RETURNED: { label: "Sent back", tone: "warning" },
	APPROVED: { label: "Approved", tone: "success" },
};

export function SubmissionTimeline({ events }: { events: SubmissionEventOutput[] }) {
	if (events.length === 0) {
		return (
			<EmptyState className="py-6">
				<EmptyStateIcon icon={History} />
				<EmptyStateTitle>No activity yet</EmptyStateTitle>
				<EmptyStateDescription>Saves, submissions, and review decisions appear here.</EmptyStateDescription>
			</EmptyState>
		);
	}

	return (
		<ul className="flex flex-col divide-y divide-border-default" data-testid="submission-timeline">
			{events.map((event) => {
				const cfg = ACTION_CONFIG[event.action] ?? { label: event.action, tone: "neutral" as const };
				return (
					<li key={event.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<div className="flex items-center gap-2">
								<Badge tone={cfg.tone}>{cfg.label}</Badge>
								<span className="text-sm font-medium text-text-primary">{event.actorName}</span>
							</div>
							<span className="text-xs text-text-secondary">{formatDateTime(event.createdAt)}</span>
						</div>
						{event.comment && (
							<p className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-primary">{event.comment}</p>
						)}
					</li>
				);
			})}
		</ul>
	);
}
