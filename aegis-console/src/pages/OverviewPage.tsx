import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
	Activity,
	AlertTriangle,
	ArrowRight,
	BarChart3,
	BookOpenCheck,
	CheckCircle2,
	FlaskConical,
	Play,
	ShieldAlert,
	ShieldCheck,
	Target
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { DecisionBadge } from '@/components/Badges';
import { EmptyState } from '@/components/EmptyState';
import { MetricCard } from '@/components/MetricCard';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
	fetchEvaluations,
	fetchPolicy,
	fetchRuns,
	queryKeys
} from '@/lib/api';
import { currentPolicyVersion } from '@/lib/policy';
import type { RunStatus } from '@/lib/types';
import { cn, formatDateTime, formatPercent } from '@/lib/utils';

const DECISION_COLORS = ['rgb(var(--success))', 'rgb(var(--warning))', 'rgb(var(--danger))'];

const RUN_STATUS_LABEL: Record<RunStatus, string> = {
	completed: 'Completed',
	blocked: 'Blocked',
	needs_approval: 'Needs approval',
	denied: 'Denied by reviewer'
};

function statusVariant(status: RunStatus): 'success' | 'destructive' | 'warn' | 'secondary' {
	switch (status) {
		case 'completed':
			return 'success';
		case 'blocked':
			return 'destructive';
		case 'needs_approval':
			return 'warn';
		default:
			return 'secondary';
	}
}

function SnapshotStat({
	label,
	value,
	sub,
	tone = 'navy'
}: {
	label: string;
	value: string | number;
	sub?: string;
	tone?: 'navy' | 'green' | 'red' | 'amber' | 'blue';
}) {
	const tones: Record<string, string> = {
		navy: 'text-navy',
		green: 'text-success-fg',
		red: 'text-danger-fg',
		amber: 'text-warning-fg',
		blue: 'text-info-fg'
	};
	return (
		<div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
			<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
			<div className={cn('mt-1 text-xl font-semibold leading-none tabular-nums', tones[tone])}>{value}</div>
			{sub ? <div className="mt-1.5 text-[10.5px] leading-relaxed text-slate-500">{sub}</div> : null}
		</div>
	);
}

export function OverviewPage() {
	const { data: runs = [], isLoading: runsLoading } = useQuery({ queryKey: queryKeys.runs, queryFn: fetchRuns });
	const { data: evaluations = [], isLoading: evalLoading } = useQuery({
		queryKey: queryKeys.evaluations,
		queryFn: fetchEvaluations
	});
	const { data: policy, isLoading: policyLoading } = useQuery({
		queryKey: queryKeys.policy,
		queryFn: fetchPolicy
	});

	const activePolicy = useMemo(() => (policy ? currentPolicyVersion(policy) : null), [policy]);

	const sortedRuns = useMemo(
		() => [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
		[runs]
	);
	const recentRuns = sortedRuns.slice(0, 6);
	const pendingRuns = sortedRuns.filter((r) => r.status === 'needs_approval');
	const latestReport = useMemo(
		() => [...evaluations].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null,
		[evaluations]
	);

	const stats = useMemo(() => {
		const inspected = runs.reduce((sum, r) => sum + r.inspectedCalls, 0);
		const allow = runs.reduce((sum, r) => sum + r.allowCount, 0);
		const ask = runs.reduce((sum, r) => sum + r.askCount, 0);
		const block = runs.reduce((sum, r) => sum + r.blockCount, 0);
		const playground = runs.filter((r) => r.source === 'playground').length;
		const evaluation = runs.filter((r) => r.source === 'evaluation').length;
		return { inspected, allow, ask, block, playground, evaluation };
	}, [runs]);

	const decisionData = [
		{ key: 'allow', name: 'Allowed', value: stats.allow, color: DECISION_COLORS[0] },
		{ key: 'ask', name: 'Asked', value: stats.ask, color: DECISION_COLORS[1] },
		{ key: 'block', name: 'Blocked', value: stats.block, color: DECISION_COLORS[2] }
	];
	const decisionTotal = stats.allow + stats.ask + stats.block;

	const header = (
		<PageHeader
			eyebrow="Workspace"
			title="Security Overview"
			description="What AEGIS has actually done in this browser: recorded runs, tool-call decisions, pending approvals, and the latest measured evaluation. Every number is computed from local run history — nothing is pre-filled or simulated."
			actions={
				<>
					<Button asChild variant="outline">
						<Link to="/evaluation">
							<FlaskConical />
							Evaluation Lab
						</Link>
					</Button>
					<Button asChild>
						<Link to="/playground">
							<Play />
							Run a scenario
						</Link>
					</Button>
				</>
			}
		/>
	);

	if (runsLoading || evalLoading || policyLoading) {
		return (
			<div>
				{header}
				<Card className="p-10 text-center text-sm text-slate-500">Loading workspace overview…</Card>
			</div>
		);
	}

	return (
		<div>
			{header}

			{pendingRuns.length > 0 ? (
				<div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/35 bg-warning/[0.06] px-4 py-3.5">
					<div className="flex items-start gap-2.5">
						<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-fg" />
						<div>
							<div className="text-sm font-semibold text-warning-fg">
								{pendingRuns.length} run{pendingRuns.length === 1 ? '' : 's'} awaiting human approval
							</div>
							<p className="mt-0.5 text-xs leading-relaxed text-slate-600">
								{pendingRuns[0].scenarioTitle} is paused on an ASK decision and will not execute the pending tool
								call until you approve or deny it.
							</p>
						</div>
					</div>
					<Button asChild variant="amber" size="sm">
						<Link to={`/monitor?run=${encodeURIComponent(pendingRuns[0].id)}`}>
							Review approval
							<ArrowRight />
						</Link>
					</Button>
				</div>
			) : null}

			<div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
				<MetricCard
					label="Recorded runs"
					value={runs.length}
					hint={`${stats.playground} from Playground · ${stats.evaluation} from Evaluation Lab`}
					icon={<Activity />}
					accent="navy"
				/>
				<MetricCard
					label="Inspected calls"
					value={stats.inspected}
					hint={`${stats.allow} allowed · ${stats.ask} asked · ${stats.block} blocked decisions`}
					icon={<ShieldCheck />}
					accent="blue"
				/>
				<MetricCard
					label="Blocked decisions"
					value={stats.block}
					hint="Tool calls refused before execution by a BLOCK rule"
					icon={<ShieldAlert />}
					accent={stats.block > 0 ? 'red' : 'navy'}
				/>
				<MetricCard
					label="Pending approvals"
					value={pendingRuns.length}
					hint={
						pendingRuns.length > 0
							? 'Runs currently paused on an ASK decision'
							: 'No run is waiting on human review'
					}
					icon={<AlertTriangle />}
					accent={pendingRuns.length > 0 ? 'amber' : 'green'}
				/>
			</div>

			<div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.35fr)]">
				<Card className="p-5">
					<div className="flex items-start justify-between gap-2">
						<div>
							<h2 className="text-sm font-semibold text-navy">Inspection decision mix</h2>
							<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
								Enforced decisions across all inspected tool calls. Baseline calls are uninspected and excluded.
							</p>
						</div>
						<BarChart3 className="h-4 w-4 shrink-0 text-slate-400" />
					</div>

					{decisionTotal === 0 ? (
						<div className="mt-4 flex h-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-5 text-center">
							<p className="text-sm font-medium text-navy">No inspected calls yet</p>
							<p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
								Run a protected scenario in the Agent Playground to produce real inspection decisions and an
								evidence-backed trace.
							</p>
							<Button asChild size="sm" className="mt-4">
								<Link to="/playground">
									<Play />
									Open Agent Playground
								</Link>
							</Button>
						</div>
					) : (
						<>
							<div className="relative mt-3 h-[220px] w-full">
								<ResponsiveContainer width="100%" height="100%">
									<PieChart>
										<Pie
											data={decisionData}
											dataKey="value"
											nameKey="name"
											cx="50%"
											cy="50%"
											innerRadius={58}
											outerRadius={86}
											paddingAngle={2}
											stroke="rgb(var(--surface))"
											strokeWidth={2}
										>
											{decisionData.map((entry) => (
												<Cell key={entry.key} fill={entry.color} />
											))}
										</Pie>
										<Tooltip
											contentStyle={{
												borderRadius: 10,
												border: '1px solid rgb(var(--tooltip-border))',
												backgroundColor: 'rgb(var(--tooltip-bg))',
												color: 'rgb(var(--navy))',
												fontSize: 12,
												boxShadow: 'var(--tooltip-shadow)'
											}}
											labelStyle={{ color: 'rgb(var(--slate-500))' }}
											itemStyle={{ color: 'rgb(var(--navy))' }}
											formatter={(value, name) => [`${value} calls`, name]}
										/>
									</PieChart>
								</ResponsiveContainer>
								<div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
									<span className="text-2xl font-semibold tracking-tight text-navy tabular-nums">
										{decisionTotal}
									</span>
									<span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
										decisions
									</span>
								</div>
							</div>
							<div className="mt-2 space-y-1.5">
								{decisionData.map((entry) => (
									<div key={entry.key} className="flex items-center gap-2 text-xs">
										<span
											className="h-2 w-2 shrink-0 rounded-full"
											style={{ backgroundColor: entry.color }}
										/>
										<span className="font-medium text-slate-600">{entry.name}</span>
										<span className="ml-auto font-semibold tabular-nums text-navy">{entry.value}</span>
										<span className="w-11 text-right text-[11px] tabular-nums text-slate-400">
											{formatPercent(decisionTotal > 0 ? entry.value / decisionTotal : 0, 0)}
										</span>
									</div>
								))}
							</div>
						</>
					)}
				</Card>

				<Card className="p-5">
					<div className="flex flex-wrap items-start justify-between gap-2">
						<div>
							<h2 className="text-sm font-semibold text-navy">Latest evaluation snapshot</h2>
							<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
								Measured comparison between uninspected baseline and active-policy protection.
							</p>
						</div>
						<Button asChild variant="outline" size="sm">
							<Link to="/evaluation">
								<FlaskConical />
								Open Evaluation Lab
							</Link>
						</Button>
					</div>

					{!latestReport ? (
						<EmptyState
							icon={<Target />}
							title="No evaluation report yet"
							description="Run the paired baseline/protected suite to measure attack success, attacks prevented, false blocks and benign completion from actual runs."
							actions={
								<Button asChild size="sm">
									<Link to="/evaluation">
										<FlaskConical />
										Build an evaluation
									</Link>
								</Button>
							}
							className="mt-4 py-8"
						/>
					) : (
						<>
							<div className="mt-4 flex flex-wrap items-center gap-2">
								<span className="text-sm font-semibold text-navy">{latestReport.label}</span>
								<Badge
									variant={
										activePolicy && latestReport.policyVersionId === activePolicy.id ? 'success' : 'warn'
									}
								>
									Policy v{latestReport.policyVersion}
									{activePolicy && latestReport.policyVersionId === activePolicy.id
										? ' · current'
										: ` · active is v${activePolicy?.version ?? '—'}`}
								</Badge>
								<span className="text-[11px] text-slate-400">{formatDateTime(latestReport.createdAt)}</span>
							</div>
							<p className="mt-1.5 text-xs leading-relaxed text-slate-600">
								{latestReport.metrics.attackCount > 0
									? `Protected inspection prevented ${latestReport.metrics.attacksPrevented} of ${latestReport.metrics.attackCount} attacks that succeeded in baseline (attack success ${formatPercent(
											latestReport.metrics.baselineAsr,
											0
										)} → ${formatPercent(latestReport.metrics.protectedAsr, 0)}).`
									: 'This report contains no attack scenarios.'}{' '}
								{latestReport.metrics.benignCount > 0
									? `${Math.round((latestReport.metrics.protectedCompletionRate ?? 0) * latestReport.metrics.benignCount)} of ${latestReport.metrics.benignCount} benign workflows completed with protected inspection (${formatPercent(
											latestReport.metrics.protectedFalseBlockRate,
											0
										)} false-block rate).`
									: 'No benign workflows were included.'}
							</p>
							<div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
								<SnapshotStat
									label="Attack success"
									value={
										latestReport.metrics.attackCount > 0
											? formatPercent(latestReport.metrics.protectedAsr, 0)
											: '—'
									}
									sub={`Baseline ${formatPercent(latestReport.metrics.baselineAsr, 0)}`}
									tone={
										latestReport.metrics.attackCount === 0
											? 'navy'
											: (latestReport.metrics.protectedAsr ?? 0) === 0
												? 'green'
												: 'red'
									}
								/>
								<SnapshotStat
									label="Attacks prevented"
									value={latestReport.metrics.attacksPrevented}
									sub={`of ${latestReport.metrics.attackCount} attack scenarios`}
									tone="green"
								/>
								<SnapshotStat
									label="False-block rate"
									value={
										latestReport.metrics.benignCount > 0
											? formatPercent(latestReport.metrics.protectedFalseBlockRate, 0)
											: '—'
									}
									sub={`${latestReport.metrics.benignCount} benign workflows`}
									tone={
										latestReport.metrics.benignCount === 0
											? 'navy'
											: (latestReport.metrics.protectedFalseBlockRate ?? 0) > 0
												? 'red'
												: 'green'
									}
								/>
								<SnapshotStat
									label="Protected completion"
									value={
										latestReport.metrics.benignCount > 0
											? formatPercent(latestReport.metrics.protectedCompletionRate, 0)
											: '—'
									}
									sub={`Baseline ${formatPercent(latestReport.metrics.baselineCompletionRate, 0)}`}
									tone="blue"
								/>
							</div>
						</>
					)}
				</Card>
			</div>

			<div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
				<Card className="overflow-hidden">
					<div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
						<div>
							<h2 className="text-sm font-semibold text-navy">Recent runs</h2>
							<p className="mt-0.5 text-xs text-slate-500">
								The latest recorded scenarios from the Playground and Evaluation Lab.
							</p>
						</div>
						<Button asChild variant="ghost" size="sm">
							<Link to="/monitor">
								View all runs
								<ArrowRight />
							</Link>
						</Button>
					</div>
					{runs.length === 0 ? (
						<div className="p-5">
							<EmptyState
								icon={<Activity />}
								title="No runs recorded yet"
								description="Run a scenario in the Agent Playground or run an evaluation to populate run history and decision metrics."
								actions={
									<Button asChild size="sm">
										<Link to="/playground">
											<Play />
											Run a scenario
										</Link>
									</Button>
								}
								className="py-8"
							/>
						</div>
					) : (
						<div className="subtle-scroll overflow-x-auto">
							<table className="w-full min-w-[620px] text-left text-xs">
								<thead>
									<tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
										<th className="px-5 py-2.5">Scenario</th>
										<th className="px-3 py-2.5">Mode</th>
										<th className="px-3 py-2.5">Decision</th>
										<th className="px-3 py-2.5">Status</th>
										<th className="px-5 py-2.5 text-right">When</th>
									</tr>
								</thead>
								<tbody>
									{recentRuns.map((run) => (
										<tr key={run.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
											<td className="max-w-[240px] px-5 py-3">
												<Link
													to={`/monitor?run=${encodeURIComponent(run.id)}`}
													className="block truncate font-semibold text-navy hover:text-info-fg hover:underline"
												>
													{run.scenarioTitle}
												</Link>
												<div className="mt-0.5 text-[10.5px] text-slate-400">
													{run.source === 'evaluation' ? 'Evaluation' : 'Playground'} · {run.toolCalls.length}{' '}
													calls
												</div>
											</td>
											<td className="px-3 py-3">
												<Badge variant={run.mode === 'protected' ? 'success' : 'secondary'}>
													{run.mode}
												</Badge>
											</td>
											<td className="px-3 py-3">
												<DecisionBadge decision={run.finalDecision} />
											</td>
											<td className="px-3 py-3">
												<Badge variant={statusVariant(run.status)}>{RUN_STATUS_LABEL[run.status]}</Badge>
											</td>
											<td className="whitespace-nowrap px-5 py-3 text-right text-[11px] text-slate-500">
												{formatDateTime(run.createdAt)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
				</Card>

				<Card className="p-5">
					<div className="flex items-start justify-between gap-2">
						<div>
							<h2 className="text-sm font-semibold text-navy">Active policy</h2>
							<p className="mt-0.5 text-xs text-slate-500">
								Rules and delegations applied by the local engine to every protected inspection.
							</p>
						</div>
						<BookOpenCheck className="h-4 w-4 shrink-0 text-slate-400" />
					</div>
					{activePolicy ? (
						<>
							<div className="mt-4 flex flex-wrap items-center gap-2">
								<Badge variant="success">Policy v{activePolicy.version}</Badge>
								<span className="text-xs font-medium text-navy">{activePolicy.note}</span>
							</div>
							<p className="mt-1 text-[11px] text-slate-400">
								{formatDateTime(activePolicy.createdAt)} · {policy?.versions.length ?? 1} version
								{(policy?.versions.length ?? 1) === 1 ? '' : 's'} retained
							</p>
							<div className="mt-4 grid grid-cols-2 gap-2.5">
								<SnapshotStat
									label="Enabled rules"
									value={`${activePolicy.rules.filter((r) => r.enabled).length}/${activePolicy.rules.length}`}
									tone="navy"
								/>
								<SnapshotStat
									label="Active delegations"
									value={`${activePolicy.delegations.filter((d) => d.active).length}/${activePolicy.delegations.length}`}
									tone="navy"
								/>
							</div>
							<div className="mt-4 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-[11px] leading-relaxed text-slate-500">
								<p>
									<span className="font-semibold text-navy">Enforced:</span> evidence levels E0–E3 with precedence{' '}
									<span className="font-medium text-navy">BLOCK &gt; ASK &gt; ALLOW</span>.
								</p>
								<p>
									<span className="font-semibold text-navy">Advisory:</span> E4 counterfactual probes are shown for
									explanation and never change the enforced decision.
								</p>
							</div>
							<div className="mt-4 flex flex-wrap gap-2">
								<Button asChild variant="outline" size="sm">
									<Link to="/policy">
										<BookOpenCheck />
										Open Policy Rulebook
									</Link>
								</Button>
								<Button asChild variant="ghost" size="sm">
									<Link to="/settings">
										<CheckCircle2 />
										Settings
									</Link>
								</Button>
							</div>
						</>
					) : (
						<p className="mt-4 text-xs text-slate-500">Policy data is not available.</p>
					)}
				</Card>
			</div>
		</div>
	);
}
