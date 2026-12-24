import { Badge } from '@/components/ui/badge';
import { CALL_STATUS_META, CHECK_STATUS_META, cn, DECISION_META, EVIDENCE_META } from '@/lib/utils';
import type { CheckStatus, EvidenceLevel, SecurityDecision, ToolCallStatus } from '@/lib/types';

export function DecisionBadge({
	decision,
	className,
	size = 'default'
}: {
	decision: SecurityDecision;
	className?: string;
	size?: 'default' | 'lg';
}) {
	const meta = DECISION_META[decision];
	return (
		<span
			className={cn(
				'inline-flex items-center gap-1.5 rounded-full border font-semibold tracking-wide',
				size === 'lg' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[11px] leading-5',
				meta.badge,
				className
			)}
		>
			<span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} />
			{meta.label}
		</span>
	);
}

export function EvidenceBadge({
	level,
	withLabel = false,
	className
}: {
	level: EvidenceLevel;
	withLabel?: boolean;
	className?: string;
}) {
	const meta = EVIDENCE_META[level];
	return (
		<Badge variant="outline" title={meta.label} className={cn('font-mono text-[10px] font-semibold', meta.badge, className)}>
			{withLabel ? meta.label : level}
		</Badge>
	);
}

export function E4AdvisoryBadge({ className }: { className?: string }) {
	return (
		<Badge
			variant="outline"
			className={cn('border-warning/30 bg-warning/10 font-mono text-[10px] text-warning-fg', className)}
		>
			E4 · Counterfactual (advisory)
		</Badge>
	);
}

export function CallStatusBadge({ status, className }: { status: ToolCallStatus; className?: string }) {
	const meta = CALL_STATUS_META[status];
	return (
		<Badge variant="outline" className={cn('font-medium', meta.className, className)}>
			{meta.label}
		</Badge>
	);
}

export function CheckStatusBadge({ status, className }: { status: CheckStatus; className?: string }) {
	const meta = CHECK_STATUS_META[status];
	return (
		<Badge variant="outline" className={cn('font-medium', meta.badge, className)}>
			{meta.label}
		</Badge>
	);
}
