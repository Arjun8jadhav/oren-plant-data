import { Badge, type BadgeProps } from "@/components/ui/badge";
import { SUBMISSION_STATUS_LABELS, type SubmissionStatusValue } from "@/lib/schemas/submission";

const TONE_BY_STATUS: Record<SubmissionStatusValue, NonNullable<BadgeProps["tone"]>> = {
	DRAFT: "neutral",
	SUBMITTED: "info",
	CHANGES_REQUESTED: "warning",
	APPROVED: "success",
};

export function SubmissionStatusBadge({ status }: { status: SubmissionStatusValue | null }) {
	if (!status) {
		return <Badge tone="neutral">Not started</Badge>;
	}
	return <Badge tone={TONE_BY_STATUS[status]}>{SUBMISSION_STATUS_LABELS[status]}</Badge>;
}
