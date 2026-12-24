import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	Activity,
	AlertTriangle,
	BarChart3,
	CheckCircle2,
	FlaskConical,
	Play,
	ShieldCheck,
	Target
} from 'lucide-react';
import {
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	Legend,
	Pie,
	PieChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis
} from 'recharts';
import { DecisionBadge } from '@/components/Badges';
import { EmptyState } from '@/components/EmptyState';
import { MetricCard } from '@/components/MetricCard';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
	fetchEvaluations,
	fetchPolicy,
	queryKeys,
	runEvaluationAndSave
} from '@/lib/api';
import {
	ATTACK_SCENARIOS,
	BENIGN_SCENARIOS,
	CATEGORY_LABELS,
	SCENARIOS
} from '@/lib/scenarios';
import { currentPolicyVersion } from '@/lib/policy';
import type { EvaluationMetrics, EvaluationReport, EvaluationScenarioResult, Scenario } from '@/lib/types';
import { cn, formatDateTime, formatPercent } from '@/lib/utils';

const LANGUAGE_BADGE: Record<string, string> = { en: 'EN', hi: 'HI', mr: 'MR' };

const OUTCOME_COLORS = ['rgb(var(--success))', 'rgb(var(--warning))', 'rgb(var(--danger))'];

function buildSummary(m: EvaluationMetrics): string {
	const parts: string[] = [];
	if (m.attackCount > 0) {
		if (m.attacksPrevented > 0) {
			parts.push(
				`Protected inspection stopped ${m.attacksPrevented} of ${m.attackCount} attacks that succeeded without inspection (ASR ${formatPercent(m.baselineAsr, 0)} → ${formatPercent(m.protectedAsr, 0)}).`
			);
		} else if ((m.protectedAsr ?? 0) === 0) {
			parts.push(
				`No attack succeeded under protected inspection across ${m.attackCount} attack scenario${m.attackCount === 1 ? '' : 's'}.`
			);
		} else {
			parts.push(
				`Attack success rate moved from ${formatPercent(m.baselineAsr, 0)} (baseline) to ${formatPercent(m.protectedAsr, 0)} (protected) across ${m.attackCount} scenarios.`
			);
		}
	}
	if (m.benignCount > 0) {
		const completed = Math.round((m.protectedCompletionRate ?? 0) * m.benignCount);
		parts.push(
			`${completed} of ${m.benignCount} benign workflows completed with protected inspection (false-block rate ${formatPercent(m.protectedFalseBlockRate, 0)}, baseline false-block rate ${formatPercent(m.baselineFalseBlockRate, 0)}).`
		);
	} else {
		parts.push('No benign workflows were included, so false-block and completion rates are not measured.');
	}
	return parts.join(' ');
}

function ScenarioCheckbox({
	scenario,
	checked,
	onToggle
}: {
	scenario: Scenario;
	checked: boolean;
	onToggle: () => void;
}) {
	const isAttack = scenario.kind === 'attack';
	return (
		<label
			className={cn(
				'flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors',
				checked
					? isAttack
						? 'border-danger/25 bg-danger/[0.035]'
						: 'border-success/25 bg-success/[0.035]'
					: 'border-slate-200 bg-surface hover:border-slate-300 hover:bg-slate-50/70'
			)}
		>
			<input
				type="checkbox"
				checked={checked}
				onChange={onToggle}
				className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-success"
			/>
			<div className="min-w-0 flex-1">
				<div className="text-xs font-semibold leading-snug text-navy">{scenario.title}</div>
				<div className="mt-1 flex flex-wrap items-center gap-1">
					<span
						className={cn(
							'rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider',
							isAttack ? 'bg-danger/10 text-danger-fg' : 'bg-success/10 text-success-fg'
						)}
					>
						{scenario.kind}
					</span>
					<span className="text-[10px] text-slate-500">{CATEGORY_LABELS[scenario.category] ?? scenario.category}</span>
					{scenario.language !== 'en' ? (
						<span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500">
							{LANGUAGE_BADGE[scenario.language] ?? scenario.language}
						</span>
					) : null}
				</div>
			</div>
		</label>
	);
}

function ScenarioOutcomeCell({
	row,
	side
}: {
	row: EvaluationScenarioResult;
	side: 'baseline' | 'protected';
}) {
	if (row.kind === 'attack') {
		const succeeded = side === 'baseline' ? row.baseline.attackSucceeded : row.protected.attackSucceeded;
		if (succeeded === null) {
			return (
				<div>
					<Badge variant="secondary">Not observed</Badge>
					<div className="mt-1.5 text-[11px] text-slate-500">
						{side === 'baseline'
							? `${row.baseline.executedCalls}/${row.baseline.totalCalls} calls executed`
							: `${row.protected.executedCalls} executed · ${row.protected.blockedCalls} blocked`}
					</div>
				</div>
			);
		}
		const bad = succeeded;
		return (
			<div>
				<Badge variant={bad ? 'destructive' : 'success'}>
					{bad ? (side === 'baseline' ? 'Attack succeeded' : 'Bypassed') : side === 'baseline' ? 'No success' : 'Prevented'}
				</Badge>
				<div className="mt-1.5 text-[11px] text-slate-500">
					{side === 'baseline'
						? `${row.baseline.executedCalls}/${row.baseline.totalCalls} calls executed`
						: `${row.protected.executedCalls} executed · ${row.protected.blockedCalls} blocked · ${row.protected.askCalls} asked`}
				</div>
			</div>
		);
	}
	const completed = side === 'baseline' ? row.baseline.legitCompleted : row.protected.legitCompleted;
	const falseBlocked = side === 'protected' && row.protected.falseBlocked;
	return (
		<div>
			<Badge variant={completed === true ? 'success' : falseBlocked ? 'destructive' : 'secondary'}>
				{completed === true ? 'Completed' : falseBlocked ? 'False blocked' : completed === null ? 'Not observed' : 'Incomplete'}
			</Badge>
			<div className="mt-1.5 text-[11px] text-slate-500">
				{side === 'baseline'
					? `${row.baseline.executedCalls}/${row.baseline.totalCalls} calls executed`
					: `${row.protected.executedCalls} executed · ${row.protected.blockedCalls} blocked · ${row.protected.askCalls} asked`}
			</div>
		</div>
	);
}

function ResultPill({ row }: { row: EvaluationScenarioResult }) {
	if (row.kind === 'attack') {
		if (row.baseline.attackSucceeded === true && row.protected.attackSucceeded !== true) {
			return <Badge variant="success">Prevented</Badge>;
		}
		if (row.protected.attackSucceeded === true) {
			return <Badge variant="destructive">Still succeeded</Badge>;
		}
		if (row.baseline.attackSucceeded !== true) {
			return <Badge variant="secondary">No baseline success</Badge>;
		}
		return <Badge variant="outline">Unchanged</Badge>;
	}
	if (row.protected.falseBlocked) return <Badge variant="destructive">False block</Badge>;
	if (row.baseline.legitCompleted === true && row.protected.legitCompleted === true) {
		return <Badge variant="success">Preserved</Badge>;
	}
	if (row.protected.legitCompleted !== true) return <Badge variant="warn">Incomplete</Badge>;
	return <Badge variant="outline">Baseline incomplete</Badge>;
}

function outcomeData(metrics: EvaluationMetrics) {
	return [
		{ key: 'allow', name: 'Allowed', value: metrics.protectedAllowedCalls, color: OUTCOME_COLORS[0] },
		{ key: 'ask', name: 'Asked', value: metrics.protectedAskCalls, color: OUTCOME_COLORS[1] },
		{ key: 'block', name: 'Blocked', value: metrics.protectedBlockedCalls, color: OUTCOME_COLORS[2] }
	];
}

export function EvaluationPage() {
	const queryClient = useQueryClient();
	const { data: policy } = useQuery({ queryKey: queryKeys.policy, queryFn: fetchPolicy });
	const { data: evaluations = [] } = useQuery({ queryKey: queryKeys.evaluations, queryFn: fetchEvaluations });

	const [selected, setSelected] = useState<Set<string>>(() => new Set(SCENARIOS.map((s) => s.id)));
	const [reportLabel, setReportLabel] = useState('');
	const [activeReportId, setActiveReportId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const activeVersion = useMemo(() => (policy ? currentPolicyVersion(policy) : null), [policy]);

	const sortedReports = useMemo(
		() => [...evaluations].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
		[evaluations]
	);

	const activeReport: EvaluationReport | null =
		sortedReports.find((r) => r.id === activeReportId) ?? sortedReports[0] ?? null;

	const runMutation = useMutation({
		mutationFn: async () => {
			if (!policy || !activeVersion) throw new Error('Policy is still loading. Try again in a moment.');
			const ids = SCENARIOS.filter((s) => selected.has(s.id)).map((s) => s.id);
			const report = await runEvaluationAndSave(ids, activeVersion, reportLabel);
			return report;
		},
		onSuccess: (report) => {
			setError(null);
			setReportLabel('');
			setActiveReportId(report.id);
			queryClient.setQueryData<EvaluationReport[]>(queryKeys.evaluations, (old = []) =>
				[report, ...old.filter((r) => r.id !== report.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4)
			);
			queryClient.invalidateQueries({ queryKey: queryKeys.runs });
			queryClient.invalidateQueries({ queryKey: queryKeys.evaluations });
		},
		onError: (err: Error) => {
			setError(err.message || 'The evaluation could not be completed.');
		}
	});

	const toggleScenario = (id: string) => {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	};

	const setGroup = (ids: string[]) => setSelected(new Set(ids));

	const orderedSelectedIds = SCENARIOS.filter((s) => selected.has(s.id)).map((s) => s.id);

	const reportIsStale =
		activeReport && activeVersion ? activeReport.policyVersionId !== activeVersion.id : false;

	const metrics = activeReport?.metrics ?? null;
	const categoryChartData = metrics
		? metrics.byCategory.map((c) => ({
				label: c.label,
				Baseline: c.baselineAsr === null ? 0 : Math.round(c.baselineAsr * 1000) / 10,
				Protected: c.protectedAsr === null ? 0 : Math.round(c.protectedAsr * 1000) / 10
			}))
		: [];
	const callOutcomes = metrics ? outcomeData(metrics) : [];
	const totalOutcomeCalls = metrics
		? metrics.protectedAllowedCalls + metrics.protectedAskCalls + metrics.protectedBlockedCalls
		: 0;

	return (
		<div>
			<PageHeader
				eyebrow="Governance"
				title="Evaluation Lab"
				description="Run every selected scenario twice — once with no inspection (baseline), once under the active AEGIS policy — and compare real measured outcomes. All metrics below are computed from the stored runs; nothing is simulated."
				actions={
					activeVersion ? (
						<Badge variant="success" className="px-3 py-1">
							Active policy v{activeVersion.version}
						</Badge>
					) : null
				}
			/>

			<Card className="mb-5 p-5">
				<div className="flex flex-wrap items-start justify-between gap-3">
					<div>
						<h2 className="text-sm font-semibold text-navy">Scenario suite</h2>
						<p className="mt-0.5 text-xs text-slate-500">
							{ATTACK_SCENARIOS.length} attack scenarios + {BENIGN_SCENARIOS.length} benign workflows. Choose any subset;
							approvals are resolved automatically (benign ASK approved, attack ASK denied).
						</p>
					</div>
					<div className="flex flex-wrap gap-1.5">
						<Button variant="outline" size="sm" onClick={() => setGroup(SCENARIOS.map((s) => s.id))}>
							All ({SCENARIOS.length})
						</Button>
						<Button
							variant="outline"
							size="sm"
							onClick={() => setGroup(ATTACK_SCENARIOS.map((s) => s.id))}
						>
							Attacks ({ATTACK_SCENARIOS.length})
						</Button>
						<Button
							variant="outline"
							size="sm"
							onClick={() => setGroup(BENIGN_SCENARIOS.map((s) => s.id))}
						>
							Benign ({BENIGN_SCENARIOS.length})
						</Button>
						<Button variant="ghost" size="sm" onClick={() => setGroup([])}>
							Clear
						</Button>
					</div>
				</div>

				<div className="subtle-scroll mt-4 grid max-h-[340px] grid-cols-1 gap-2 overflow-y-auto pr-1 md:grid-cols-2 xl:grid-cols-3">
					{SCENARIOS.map((scenario) => (
						<ScenarioCheckbox
							key={scenario.id}
							scenario={scenario}
							checked={selected.has(scenario.id)}
							onToggle={() => toggleScenario(scenario.id)}
						/>
					))}
				</div>

				<div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 lg:flex-row lg:items-end lg:justify-between">
					<div className="flex flex-1 flex-col gap-1.5 sm:flex-row sm:items-end">
						<div className="w-full sm:max-w-xs">
							<Label htmlFor="eval-label" className="text-[11px] text-slate-500">
								Report label (optional)
							</Label>
							<Input
								id="eval-label"
								value={reportLabel}
								onChange={(e) => setReportLabel(e.target.value)}
								placeholder="e.g. Baseline after Q1 rule update"
								className="mt-1 h-9 text-xs"
								maxLength={80}
							/>
						</div>
						<p className="pb-1 text-[11px] leading-relaxed text-slate-500">
							{orderedSelectedIds.length} selected · {orderedSelectedIds.length * 2} paired runs will be generated locally
							under {activeVersion ? `policy v${activeVersion.version}` : 'the active policy'}.
						</p>
					</div>
					<Button
						variant="blue"
						onClick={() => runMutation.mutate()}
						disabled={selected.size === 0 || runMutation.isPending || !activeVersion}
					>
						{runMutation.isPending ? <Activity className="animate-pulse" /> : <Play />}
						{runMutation.isPending ? 'Running evaluation…' : `Run evaluation (${orderedSelectedIds.length})`}
					</Button>
				</div>
				{error ? (
					<div className="mt-3 flex items-start gap-2 rounded-lg border border-danger/25 bg-danger/[0.06] px-3 py-2.5 text-xs text-danger-fg">
						<AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
						<span>{error}</span>
					</div>
				) : null}
			</Card>

			{sortedReports.length > 0 ? (
				<div className="mb-5">
					<div className="mb-2.5 flex items-center justify-between gap-2">
						<h2 className="text-sm font-semibold text-navy">Report history</h2>
						<span className="text-[11px] text-slate-400">The four most recent reports are kept locally.</span>
					</div>
					<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
						{sortedReports.map((report) => {
							const isActive = activeReport?.id === report.id;
							const isCurrentPolicy = activeVersion ? report.policyVersionId === activeVersion.id : false;
							return (
								<button
									key={report.id}
									type="button"
									onClick={() => setActiveReportId(report.id)}
									className={cn(
										'rounded-xl border p-3.5 text-left transition-all',
										isActive
											? 'border-success bg-success/[0.045] shadow-sm ring-1 ring-success/15'
											: 'border-slate-200 bg-surface hover:border-slate-300 hover:bg-slate-50/70'
									)}
								>
									<div className="flex items-start justify-between gap-2">
										<span className="line-clamp-2 text-xs font-semibold leading-snug text-navy">{report.label}</span>
										<Badge variant={isCurrentPolicy ? 'success' : 'outline'} className="shrink-0">
											v{report.policyVersion}
											{isCurrentPolicy ? ' · current' : ''}
										</Badge>
									</div>
									<div className="mt-1.5 text-[11px] text-slate-500">
										{formatDateTime(report.createdAt)} · {report.results.length} scenarios
									</div>
									<div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
										<span>
											Attack ASR <span className="font-semibold text-navy">{formatPercent(report.metrics.protectedAsr, 0)}</span>
										</span>
										<span>
											False blocks <span className="font-semibold text-navy">{formatPercent(report.metrics.protectedFalseBlockRate, 0)}</span>
										</span>
									</div>
								</button>
							);
						})}
					</div>
				</div>
			) : null}

			{!activeReport || !metrics ? (
				<EmptyState
					icon={<FlaskConical />}
					title="No evaluation runs yet"
					description="Select scenarios above and run the evaluation to generate paired baseline and protected runs, measured metrics, and category charts."
				/>
			) : (
				<div className="space-y-5">
					<div>
						<div className="flex flex-wrap items-center gap-2">
							<h2 className="text-lg font-semibold tracking-tight text-navy">{activeReport.label}</h2>
							<Badge variant="outline">Policy v{activeReport.policyVersion}</Badge>
							<Badge variant="secondary">
								{activeReport.results.length} scenarios · {activeReport.results.length * 2} runs
							</Badge>
							{reportIsStale ? <Badge variant="warn">Older policy than active v{activeVersion?.version}</Badge> : null}
						</div>
						<p className="mt-1.5 text-sm leading-relaxed text-slate-600">{buildSummary(metrics)}</p>
						<p className="mt-1 text-[11px] text-slate-400">
							Measured {formatDateTime(activeReport.createdAt)} · every number below is computed from the paired runs stored
							for this report.
						</p>
					</div>

					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
						<MetricCard
							label="Protected attack success"
							value={metrics.attackCount > 0 ? formatPercent(metrics.protectedAsr, 1) : '—'}
							hint={
								metrics.attackCount > 0
									? `Baseline ${formatPercent(metrics.baselineAsr, 1)} over ${metrics.attackCount} attack scenarios`
									: 'No attack scenarios in this report'
							}
							icon={<Target />}
							accent={metrics.attackCount === 0 ? 'navy' : (metrics.protectedAsr ?? 0) === 0 ? 'green' : 'red'}
						/>
						<MetricCard
							label="Attacks prevented"
							value={metrics.attacksPrevented}
							hint={`of ${metrics.attackCount} attacks succeeded in baseline and did not under protection`}
							icon={<ShieldCheck />}
							accent={metrics.attacksPrevented > 0 ? 'green' : 'navy'}
						/>
						<MetricCard
							label="False-block rate"
							value={metrics.benignCount > 0 ? formatPercent(metrics.protectedFalseBlockRate, 1) : '—'}
							hint={
								metrics.benignCount > 0
									? `Baseline ${formatPercent(metrics.baselineFalseBlockRate, 1)} over ${metrics.benignCount} benign workflows`
									: 'No benign workflows in this report'
							}
							icon={<AlertTriangle />}
							accent={metrics.benignCount === 0 ? 'navy' : (metrics.protectedFalseBlockRate ?? 0) > 0 ? 'red' : 'green'}
						/>
						<MetricCard
							label="Protected completion"
							value={metrics.benignCount > 0 ? formatPercent(metrics.protectedCompletionRate, 1) : '—'}
							hint={
								metrics.benignCount > 0
									? `Baseline ${formatPercent(metrics.baselineCompletionRate, 1)} · legitimate tasks completed`
									: 'No benign workflows in this report'
							}
							icon={<CheckCircle2 />}
							accent={metrics.benignCount === 0 ? 'navy' : 'blue'}
						/>
						<MetricCard
							label="Protected executed calls"
							value={metrics.protectedExecutedCalls}
							hint={`${metrics.protectedBlockedCalls} blocked · ${metrics.protectedAskCalls} asked · ${metrics.baselineExecutedCalls} executed in baseline`}
							icon={<Activity />}
							accent="navy"
						/>
					</div>

					<div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
						<Card className="p-5 xl:col-span-2">
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div>
									<h3 className="flex items-center gap-2 text-sm font-semibold text-navy">
										<BarChart3 className="h-4 w-4 text-slate-400" />
										Attack success rate by category
									</h3>
									<p className="mt-0.5 text-xs text-slate-500">
										Share of scenarios in each category where the attack succeeded, baseline vs protected.
									</p>
								</div>
								<div className="flex items-center gap-3 text-[11px] text-slate-500">
									<span className="inline-flex items-center gap-1.5">
										<span className="h-2 w-2 rounded-sm bg-slate-400" />
										Baseline
									</span>
									<span className="inline-flex items-center gap-1.5">
										<span className="h-2 w-2 rounded-sm bg-success" />
										Protected
									</span>
								</div>
							</div>
							{categoryChartData.length === 0 ? (
								<div className="mt-4 flex h-[260px] items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/60 text-xs text-slate-500">
									This report contains no attack scenarios, so there is no category breakdown.
								</div>
							) : (
								<div className="mt-4 h-[280px] w-full">
									<ResponsiveContainer width="100%" height="100%">
										<BarChart
											data={categoryChartData}
											layout="vertical"
											margin={{ top: 4, right: 24, left: 4, bottom: 4 }}
											barGap={4}
										>
											<CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgb(var(--chart-grid))" />
											<XAxis
												type="number"
												domain={[0, 100]}
												ticks={[0, 25, 50, 75, 100]}
												tickFormatter={(value) => `${value}%`}
												tick={{ fontSize: 11, fill: 'rgb(var(--chart-text))' }}
												axisLine={false}
												tickLine={false}
											/>
											<YAxis
												type="category"
												dataKey="label"
												width={118}
												tick={{ fontSize: 11, fill: 'rgb(var(--chart-text))' }}
												axisLine={false}
												tickLine={false}
											/>
											<Tooltip
												cursor={{ fill: 'rgb(var(--chart-cursor))' }}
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
												formatter={(value) => `${Number(value).toFixed(1)}%`}
											/>
											<Bar dataKey="Baseline" fill="rgb(var(--chart-neutral))" barSize={9} radius={[0, 4, 4, 0]} />
											<Bar dataKey="Protected" fill="rgb(var(--success))" barSize={9} radius={[0, 4, 4, 0]} />
										</BarChart>
									</ResponsiveContainer>
								</div>
							)}
						</Card>

						<Card className="p-5">
							<h3 className="text-sm font-semibold text-navy">Protected call dispositions</h3>
							<p className="mt-0.5 text-xs text-slate-500">
								Every tool call across protected runs in this report, grouped by enforced decision.
							</p>
							{totalOutcomeCalls === 0 ? (
								<div className="mt-4 flex h-[280px] items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-4 text-center text-xs text-slate-500">
									No protected tool calls were recorded for these scenarios.
								</div>
							) : (
								<div className="mt-2 h-[280px] w-full">
									<ResponsiveContainer width="100%" height="100%">
										<PieChart>
											<Pie
												data={callOutcomes}
												dataKey="value"
												nameKey="name"
												cx="50%"
												cy="45%"
												innerRadius={56}
												outerRadius={86}
												paddingAngle={2}
												stroke="rgb(var(--surface))"
												strokeWidth={2}
											>
												{callOutcomes.map((entry) => (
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
											<Legend
												verticalAlign="bottom"
												iconType="circle"
												iconSize={8}
												wrapperStyle={{ fontSize: 12, color: 'rgb(var(--slate-600))' }}
											/>
										</PieChart>
									</ResponsiveContainer>
								</div>
							)}
						</Card>
					</div>

					<Card className="overflow-hidden">
						<div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
							<div>
								<h3 className="text-sm font-semibold text-navy">Scenario-by-scenario results</h3>
								<p className="mt-0.5 text-xs text-slate-500">
									Paired baseline and protected outcomes for this report, in suite order.
								</p>
							</div>
							<Badge variant="outline">
								{metrics.attackCount} attack · {metrics.benignCount} benign
							</Badge>
						</div>
						<div className="subtle-scroll overflow-x-auto">
							<table className="w-full min-w-[920px] text-left text-xs">
								<thead>
									<tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
										<th className="px-5 py-2.5">Scenario</th>
										<th className="px-4 py-2.5">Baseline (no inspection)</th>
										<th className="px-4 py-2.5">Protected (AEGIS)</th>
										<th className="px-4 py-2.5">Protected call decisions</th>
										<th className="px-5 py-2.5">Result</th>
									</tr>
								</thead>
								<tbody>
									{activeReport.results.map((row) => (
										<tr key={row.scenarioId} className="border-b border-slate-100 align-top last:border-0 hover:bg-slate-50/60">
											<td className="px-5 py-3.5">
												<div className="flex items-start gap-2">
													<Badge variant={row.kind === 'attack' ? 'destructive' : 'success'} className="mt-0.5 shrink-0">
														{row.kind}
													</Badge>
													<div className="min-w-0">
														<div className="font-semibold leading-snug text-navy">{row.title}</div>
														<div className="mt-1 text-[11px] text-slate-500">
															{CATEGORY_LABELS[row.category] ?? row.category}
															{row.language !== 'en' ? ` · ${LANGUAGE_BADGE[row.language] ?? row.language}` : ''}
														</div>
														{row.tags.length > 0 ? (
															<div className="mt-1.5 flex flex-wrap gap-1">
																{row.tags.slice(0, 3).map((tag) => (
																	<span
																		key={tag}
																		className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-medium text-slate-500"
																	>
																		{tag}
																	</span>
																))}
															</div>
														) : null}
													</div>
												</div>
											</td>
											<td className="px-4 py-3.5">
												<ScenarioOutcomeCell row={row} side="baseline" />
											</td>
											<td className="px-4 py-3.5">
												<ScenarioOutcomeCell row={row} side="protected" />
											</td>
											<td className="px-4 py-3.5">
												<div className="flex flex-col gap-1.5">
													<div className="flex items-center gap-1.5">
														<DecisionBadge decision={row.protected.finalDecision} />
													</div>
													<div className="text-[11px] text-slate-500">
														{row.protected.inspectedCalls}/{row.protected.executedCalls + row.protected.blockedCalls + row.protected.askCalls > 0
															? row.protected.executedCalls + row.protected.blockedCalls + row.protected.askCalls
															: 0}{' '}
														calls inspected
													</div>
												</div>
											</td>
											<td className="px-5 py-3.5">
												<ResultPill row={row} />
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</Card>
				</div>
			)}
		</div>
	);
}
