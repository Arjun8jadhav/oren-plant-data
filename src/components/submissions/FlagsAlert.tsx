import { AlertTriangle, Info } from "lucide-react";

import type { SubmissionFlag } from "@/lib/schemas/submission";

export function FlagsAlert({ flags }: { flags: SubmissionFlag[] }) {
	if (flags.length === 0) {
		return null;
	}

	const hasWarning = flags.some((flag) => flag.severity === "warning");
	return (
		<div
			className={
				hasWarning
					? "rounded-lg border border-badge-warning-soft-text/20 bg-badge-warning-soft-bg px-4 py-3 text-badge-warning-soft-text"
					: "rounded-lg border border-badge-info-soft-text/20 bg-badge-info-soft-bg px-4 py-3 text-badge-info-soft-text"
			}
			data-testid="submission-flags"
		>
			<div className="flex items-start gap-2.5">
				{hasWarning ? (
					<AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
				) : (
					<Info className="mt-0.5 size-4 shrink-0" aria-hidden />
				)}
				<div className="flex flex-col gap-1">
					<p className="text-sm font-semibold">{hasWarning ? "Items to double-check" : "Submission note"}</p>
					<ul className="list-disc pl-4 text-xs leading-5">
						{flags.map((flag, idx) => (
							<li key={`${flag.code}-${flag.factorKey ?? idx}`}>{flag.message}</li>
						))}
					</ul>
				</div>
			</div>
		</div>
	);
}
