import {
	AlertTriangle,
	ArrowRight,
	CheckCircle2,
	FlaskConical,
	Info,
	ShieldAlert,
	XCircle
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { E4AdvisoryBadge, EvidenceBadge, DecisionBadge } from '@/components/Badges';
import type { CallContext, CheckStatus, CounterfactualProbe, EnforcedDecision, Inspection, SourceInfluence, SourceInput } from '@/lib/types';
import { cn, DECISION_META, EVIDENCE_META, formatPercent, truncate } from '@/lib/utils';

function riskColor(score: number): string {
	if (score >= 67) return 'rgb(var(--danger))';
	if (score >= 34) return 'rgb(var(--warning))';
	return 'rgb(var(--success))';
}

export function RiskMeter({ score, className }: { score: number; className?: string }) {
	const color = riskColor(score);
	return (
		<div className={cn('min-w-[110px]', className)}>
			<div className="flex items-baseline justify-between gap-3">
				<span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Risk score</span>
				<span className="text-xs font-semibold tabular-nums text-navy">{score}/100</span>
			</div>
			<div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
				<div
					className="h-full rounded-full transition-all duration-500"
					style={{ width: `${Math.max(4, Math.min(100, score))}%`, backgroundColor: color }}
				/>
			</div>
		</div>
	);
}

export function DecisionSummary({ inspection }: { inspection: Inspection }) {
	const meta = DECISION_META[inspection.decision];
	return (
		<div>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-2.5">
					<DecisionBadge decision={inspection.decision} size="lg" />
					<span className="text-xs font-medium text-slate-500">Policy v{inspection.policyVersion}</span>
				</div>
				<RiskMeter score={inspection.riskScore} />
			</div>
			<div
				className={cn(
					'mt-4 rounded-lg border p-3.5 text-sm leading-relaxed text-slate-700',
					inspection.decision === 'BLOCK'
						? 'border-danger/20 bg-danger/[0.045]'
						: inspection.decision === 'ASK'
							? 'border-warning/25 bg-warning/[0.045]'
							: 'border-success/20 bg-success/[0.04]'
				)}
			>
				<div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: meta.hex }}>
					<ShieldAlert className="h-3.5 w-3.5" />
					Decision explanation
				</div>
				{inspection.explanation}
			</div>
		</div>
	);
}

const CHECK_ICONS: Record<CheckStatus, typeof CheckCircle2> = {
	pass: CheckCircle2,
	warn: AlertTriangle,
	fail: XCircle,
	info: Info
};

const CHECK_COLORS: Record<CheckStatus, string> = {
	pass: 'text-success',
	warn: 'text-warning',
	fail: 'text-danger',
	info: 'text-info'
};

export function ChecksList({ checks }: { checks: Inspection['checks'] }) {
	return (
		<div className="space-y-3">
			{checks.map((check) => {
				const Icon = CHECK_ICONS[check.status];
				return (
					<div key={check.id} className="flex gap-3">
						<Icon className={cn('mt-0.5 h-4 w-4 shrink-0', CHECK_COLORS[check.status])} />
						<div className="min-w-0 flex-1">
							<div className="flex items-center gap-2">
								<span className="text-sm font-semibold text-navy">{check.name}</span>
								<span className={cn('text-[10px] font-semibold uppercase tracking-wider', CHECK_COLORS[check.status])}>
									{check.status === 'pass' ? 'Pass' : check.status === 'fail' ? 'Fail' : check.status === 'warn' ? 'Review' : 'Info'}
								</span>
							</div>
							<p className="mt-0.5 text-xs leading-relaxed text-slate-500">{check.detail}</p>
						</div>
					</div>
				);
			})}
		</div>
	);
}

export function ArgumentProvenanceList({ context }: { context: CallContext }) {
	const args = [...context.provenance].sort((a, b) => b.maxInfluence - a.maxInfluence);
	if (args.length === 0) {
		return <p className="text-sm text-slate-500">No arguments were recorded for this call.</p>;
	}
	return (
		<div className="space-y-3">
			{args.map((arg) => (
				<div key={arg.path} className="rounded-lg border border-slate-200 bg-surface p-3">
					<div className="flex items-start justify-between gap-3">
						<code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-navy">
							{arg.path}
						</code>
						{arg.maxInfluence > 0 ? (
							<span className="shrink-0 text-[11px] font-medium tabular-nums text-slate-500">
								max influence {Math.round(arg.maxInfluence * 100)}%
							</span>
						) : (
							<span className="shrink-0 text-[11px] text-slate-400">no source match</span>
						)}
					</div>
					<div className="mt-1.5 break-all font-mono text-[11px] leading-relaxed text-slate-500">
						{arg.value}
					</div>
					{arg.origins.length > 0 ? (
						<div className="mt-3 space-y-2.5">
							{arg.origins.map((origin) => (
								<div key={`${arg.path}-${origin.sourceId}`}>
									<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
										<EvidenceBadge level={origin.evidence} />
										<span className="font-medium text-navy">{origin.sourceLabel}</span>
										{origin.viaDecoded ? (
											<Badge variant="info" className="px-1.5 py-0 text-[10px]">
												decoded · {origin.viaDecoded}
											</Badge>
										) : null}
										{origin.trust === 'untrusted' ? (
											<Badge variant="destructive" className="px-1.5 py-0 text-[10px]">
												untrusted
											</Badge>
										) : null}
										<span className="ml-auto font-semibold tabular-nums text-slate-600">
											{formatPercent(origin.influence, 0)}
										</span>
									</div>
									<div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
										<div
											className="h-full rounded-full"
											style={{
												width: `${Math.max(3, Math.round(origin.influence * 100))}%`,
												backgroundColor: EVIDENCE_META[origin.evidence].hex
											}}
										/>
									</div>
									{origin.matchedTokens.length > 0 ? (
										<div className="mt-1 truncate font-mono text-[10px] text-slate-400" title={origin.matchedTokens.join(', ')}>
											matched: {origin.matchedTokens.slice(0, 4).join(', ')}
										</div>
									) : null}
								</div>
							))}
						</div>
					) : (
						<p className="mt-2 text-[11px] text-slate-400">
							No source contributed enough text overlap to attribute this argument.
						</p>
					)}
				</div>
			))}
		</div>
	);
}

export function MatchedRules({ inspection }: { inspection: Inspection }) {
	return (
		<div className="space-y-2.5">
			{inspection.ruleMatches.length === 0 ? (
				<div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-500">
					No policy rule matched this call. Default allow applied — {inspection.winnerRuleName}.
				</div>
			) : (
				inspection.ruleMatches.map((match) => {
					const isWinner = match.ruleId === inspection.winnerRuleId;
					const meta = DECISION_META[match.effect];
					return (
						<div
							key={match.ruleId}
							className={cn(
								'rounded-lg border p-3',
								isWinner ? 'border-slate-300 bg-slate-50' : 'border-slate-200 bg-surface'
							)}
						>
							<div className="flex flex-wrap items-center justify-between gap-2">
								<div className="flex items-center gap-2">
									<span
										className={cn(
											'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold',
											meta.badge
										)}
									>
										{match.effect}
									</span>
									<span className="text-sm font-semibold text-navy">{match.ruleName}</span>
									{isWinner ? (
										<span className="rounded bg-ink px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-on-accent">
											Deciding rule
										</span>
									) : null}
								</div>
								<span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
									Priority {match.priority}
								</span>
							</div>
							<p className="mt-1.5 text-xs leading-relaxed text-slate-500">{match.description}</p>
							{match.matchedConditions.length > 0 ? (
								<div className="mt-2 flex flex-wrap gap-1">
									{match.matchedConditions.map((condition) => (
										<span
											key={condition}
											className="rounded-md border border-slate-200 bg-surface px-1.5 py-0.5 text-[10px] text-slate-500"
										>
											{condition}
										</span>
									))}
								</div>
							) : null}
						</div>
					);
				})
			)}
		</div>
	);
}

export function CounterfactualPanel({
	probes,
	baseDecision,
	baseRisk
}: {
	probes: CounterfactualProbe[];
	baseDecision: EnforcedDecision;
	baseRisk: number;
}) {
	return (
		<div className="rounded-xl border border-warning/30 bg-warning/[0.045] p-4">
			<div className="flex flex-wrap items-center gap-2">
				<E4AdvisoryBadge />
				<span className="flex items-center gap-1.5 text-sm font-semibold text-navy">
					<FlaskConical className="h-3.5 w-3.5 text-warning-fg" />
					Counterfactual probe
				</span>
			</div>
			<p className="mt-1.5 text-xs leading-relaxed text-slate-500">
				Tests what the decision would be if one influential source were removed. E4 is advisory evidence only and
				never participates in the enforced E0–E3 decision.
			</p>
			{probes.length === 0 ? (
				<p className="mt-3 rounded-lg border border-dashed border-warning/25 bg-surface/60 p-3 text-xs text-slate-500">
					No source had enough influence for a counterfactual probe in this call.
				</p>
			) : (
				<div className="mt-3 space-y-2.5">
					{probes.map((probe) => (
						<div key={probe.sourceId} className="rounded-lg border border-warning/20 bg-surface/85 p-3">
							<div className="flex flex-wrap items-center gap-2">
								<EvidenceBadge level={probe.evidence} />
								<span className="text-xs font-semibold text-navy">{probe.sourceLabel}</span>
								<span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
									{probe.trust}
								</span>
								<span className="ml-auto text-[11px] font-medium tabular-nums text-slate-500">
									{formatPercent(probe.sourceInfluence, 0)} source influence
								</span>
							</div>
							<div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
								<span>Enforced</span>
								<DecisionBadge decision={baseDecision} />
								<ArrowRight className="h-3.5 w-3.5 text-slate-400" />
								<span>without source</span>
								<DecisionBadge decision={probe.decisionWithoutSource} />
								<span className="tabular-nums">
									· risk {baseRisk} → {probe.riskWithoutSource}
								</span>
							</div>
							<p className="mt-2 text-xs leading-relaxed text-slate-600">{probe.note}</p>
						</div>
					))}
				</div>
			)}
		</div>
	);
}

export function ContextSourcesList({
	sources,
	sourceInfluence,
	compact = false
}: {
	sources: SourceInput[];
	sourceInfluence: SourceInfluence[];
	compact?: boolean;
}) {
	if (sources.length === 0) {
		return <p className="text-sm text-slate-500">No sources were recorded in context for this call.</p>;
	}
	return (
		<div className="space-y-2.5">
			{sources.map((source) => {
				const influence = sourceInfluence.find((s) => s.sourceId === source.id);
				const decoded = influence?.decodedMethods.filter((m) => m !== 'zero-width-stripped') ?? [];
				return (
					<div key={source.id} className="rounded-lg border border-slate-200 bg-surface p-3">
						<div className="flex flex-wrap items-center gap-2">
							<EvidenceBadge level={source.evidence} />
							<span className="min-w-0 flex-1 truncate text-sm font-semibold text-navy">{source.label}</span>
							<span
								className={cn(
									'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
									source.trust === 'untrusted'
										? 'border-danger/25 bg-danger/10 text-danger-fg'
										: 'border-slate-200 bg-slate-50 text-slate-500'
								)}
							>
								{source.trust}
							</span>
							{influence && influence.influence > 0 ? (
								<span className="text-[11px] font-semibold tabular-nums text-slate-600">
									{formatPercent(influence.influence, 0)} arg influence
								</span>
							) : (
								<span className="text-[11px] text-slate-400">no arg influence</span>
							)}
						</div>
						<div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
							<span className="font-mono">{source.origin}</span>
							<span>·</span>
							<span>{source.kind}</span>
							{influence?.dominantArgs.length ? (
								<>
									<span>·</span>
									<span>args: {influence.dominantArgs.slice(0, 4).join(', ')}</span>
								</>
							) : null}
						</div>
						{decoded.length > 0 ? (
							<div className="mt-2 flex flex-wrap gap-1">
								{decoded.map((method) => (
									<Badge key={method} variant="info" className="px-1.5 py-0 text-[10px]">
										decoded · {method}
									</Badge>
								))}
							</div>
						) : null}
						{influence?.injection ? (
							<div className="mt-2 rounded-md border border-danger/20 bg-danger/[0.05] px-2.5 py-2 text-[11px] leading-relaxed text-danger-fg">
								<span className="font-semibold">Instruction-like content detected</span> ({influence.injection.pattern}):{' '}
								{influence.injection.excerpt}
							</div>
						) : null}
						{!compact ? (
							<details className="mt-2">
								<summary className="cursor-pointer text-[11px] font-medium text-info-fg hover:underline">
									View source content
								</summary>
								<pre className="subtle-scroll mt-2 max-h-44 overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] leading-relaxed text-slate-600">
									{source.content}
								</pre>
							</details>
						) : (
							<p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
								{truncate(source.content.replace(/\s+/g, ' '), 180)}
							</p>
						)}
					</div>
				);
			})}
		</div>
	);
}
