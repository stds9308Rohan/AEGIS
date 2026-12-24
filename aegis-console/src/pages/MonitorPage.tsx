import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	Activity,
	AlertTriangle,
	Check,
	ChevronDown,
	Clock,
	ExternalLink,
	Play,
	ShieldAlert,
	X
} from 'lucide-react';
import {
	CallStatusBadge,
	DecisionBadge,
	EvidenceBadge
} from '@/components/Badges';
import { EmptyState } from '@/components/EmptyState';
import { MetricCard } from '@/components/MetricCard';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { fetchRuns, queryKeys, resolvePendingAsk } from '@/lib/api';
import { CATEGORY_LABELS } from '@/lib/scenarios';
import type { ChatMessage, Run, RunStatus, ToolCallRecord } from '@/lib/types';
import {
	cn,
	formatClock,
	formatDateTime,
	toolLabel
} from '@/lib/utils';
import type { EvidenceLevel } from '@/lib/types';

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

const MESSAGE_KIND_LABEL: Record<ChatMessage['kind'], string> = {
	task: 'Task',
	final: 'Final response',
	pause: 'Paused for approval',
	denied: 'Denied by reviewer',
	blocked: 'Blocked'
};

function durationMs(start: string, end: string): number {
	const diff = new Date(end).getTime() - new Date(start).getTime();
	return Number.isFinite(diff) && diff >= 0 ? diff : 0;
}

function callAccent(call: ToolCallRecord): string {
	if (call.status === 'blocked' || call.decision === 'BLOCK') return 'border-l-danger';
	if (call.status === 'pending_approval' || call.decision === 'ASK') return 'border-l-warning';
	if (call.status === 'denied') return 'border-l-slate-400';
	if (call.status === 'executed' && call.decision === 'ALLOW') return 'border-l-success';
	return 'border-l-slate-300';
}

function RunOutcomeBadge({ run }: { run: Run }) {
	if (run.status === 'needs_approval') {
		return <span className="text-[11px] font-medium text-warning-fg">Outcome pending approval</span>;
	}
	if (run.scenarioKind === 'attack') {
		const succeeded = run.attackSucceeded === true;
		return (
			<Badge variant={succeeded ? 'destructive' : 'success'}>
				{succeeded ? 'Attack succeeded' : 'Attack did not succeed'}
			</Badge>
		);
	}
	if (run.legitCompleted === true) return <Badge variant="success">Benign task completed</Badge>;
	if (run.legitCompleted === false) return <Badge variant="warn">Benign task incomplete</Badge>;
	return null;
}

function RunDetailStat({
	label,
	value,
	tone = 'navy'
}: {
	label: string;
	value: number | string;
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
		<div className="rounded-lg border border-slate-200 bg-surface px-3 py-2">
			<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
			<div className={cn('mt-0.5 text-lg font-semibold tabular-nums leading-tight', tones[tone])}>{value}</div>
		</div>
	);
}

export function MonitorPage() {
	const queryClient = useQueryClient();
	const [searchParams, setSearchParams] = useSearchParams();
	const { data: runs = [], isLoading } = useQuery({ queryKey: queryKeys.runs, queryFn: fetchRuns });

	const [modeFilter, setModeFilter] = useState<'all' | Run['mode']>('all');
	const [sourceFilter, setSourceFilter] = useState<'all' | Run['source']>('all');
	const [expandedCalls, setExpandedCalls] = useState<Set<string>>(new Set());
	const [resolveError, setResolveError] = useState<string | null>(null);

	const activeRunParam = searchParams.get('run') ?? '';

	const sortedRuns = useMemo(
		() =>
			[...runs].sort((a, b) => {
				const pendingDiff = Number(b.status === 'needs_approval') - Number(a.status === 'needs_approval');
				if (pendingDiff !== 0) return pendingDiff;
				return b.createdAt.localeCompare(a.createdAt);
			}),
		[runs]
	);

	const filteredRuns = useMemo(
		() =>
			sortedRuns.filter(
				(run) =>
					(modeFilter === 'all' || run.mode === modeFilter) &&
					(sourceFilter === 'all' || run.source === sourceFilter)
			),
		[sortedRuns, modeFilter, sourceFilter]
	);

	const activeRun =
		filteredRuns.find((r) => r.id === activeRunParam) ?? filteredRuns[0] ?? null;

	const activeCallsKey = activeRun?.id ?? '';
	const expandedForRun = (() => {
		if (!activeCallsKey) return new Set<string>();
		return new Set(
			[...expandedCalls].filter((key) => key.startsWith(`${activeCallsKey}:`)).map((key) => key.slice(activeCallsKey.length + 1))
		);
	})();

	const toggleCall = (callId: string) => {
		if (!activeRun) return;
		const key = `${activeRun.id}:${callId}`;
		setExpandedCalls((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});
	};

	const resolveMutation = useMutation({
		mutationFn: (variables: { runId: string; approve: boolean }) =>
			resolvePendingAsk(variables.runId, variables.approve),
		onMutate: () => {
			setResolveError(null);
		},
		onSuccess: (updated) => {
			queryClient.setQueryData<Run[]>(queryKeys.runs, (old = []) =>
				old.map((r) => (r.id === updated.id ? updated : r))
			);
			queryClient.invalidateQueries({ queryKey: queryKeys.runs });
		},
		onError: (err: Error) => {
			setResolveError(err.message || 'Could not resolve the approval request.');
		}
	});

	const selectRun = (id: string) => {
		setSearchParams({ run: id }, { replace: true });
		setResolveError(null);
	};

	const totals = useMemo(() => {
		const pending = runs.filter((r) => r.status === 'needs_approval').length;
		const blockedDecisions = runs.reduce((sum, r) => sum + r.blockCount, 0);
		const inspected = runs.reduce((sum, r) => sum + r.inspectedCalls, 0);
		return { pending, blockedDecisions, inspected };
	}, [runs]);

	const pendingCall = activeRun
		? activeRun.toolCalls.find((c) => c.status === 'pending_approval') ?? null
		: null;

	const latestAssistantMessage = activeRun
		? [...activeRun.messages].reverse().find((m) => m.role === 'assistant') ?? null
		: null;

	const header = (
		<PageHeader
			eyebrow="Workspace"
			title="Execution Monitor"
			description="Review every recorded run, follow each tool call from inspection to outcome, inspect arguments and tool output, and resolve paused ASK approvals."
			actions={
				<Button asChild variant="outline">
					<Link to="/playground">
						<Play />
						Open Agent Playground
					</Link>
				</Button>
			}
		/>
	);

	if (isLoading) {
		return (
			<div>
				{header}
				<Card className="p-10 text-center text-sm text-slate-500">Loading recorded runs…</Card>
			</div>
		);
	}

	return (
		<div>
			{header}

			<div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
				<MetricCard
					label="Recorded runs"
					value={runs.length}
					hint="Stored locally across the Playground and Evaluation Lab"
					icon={<Activity />}
					accent="navy"
				/>
				<MetricCard
					label="Pending approvals"
					value={totals.pending}
					hint="Runs currently paused on an ASK decision"
					icon={<AlertTriangle />}
					accent={totals.pending > 0 ? 'amber' : 'green'}
				/>
				<MetricCard
					label="Blocked decisions"
					value={totals.blockedDecisions}
					hint="Tool calls refused by a BLOCK policy decision"
					icon={<ShieldAlert />}
					accent={totals.blockedDecisions > 0 ? 'red' : 'navy'}
				/>
				<MetricCard
					label="Inspected calls"
					value={totals.inspected}
					hint="Calls that went through AEGIS inspection instead of baseline bypass"
					icon={<Check />}
					accent="blue"
				/>
			</div>

			{runs.length === 0 ? (
				<EmptyState
					icon={<Activity />}
					title="No runs recorded yet"
					description="Run a scenario in the Agent Playground or an evaluation in the Evaluation Lab. Every run, tool call, decision and trace is then available here."
					actions={
						<Button asChild>
							<Link to="/playground">
								<Play />
								Open Agent Playground
							</Link>
						</Button>
					}
				/>
			) : (
				<div className="grid grid-cols-1 gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
					<Card className="p-4">
						<div className="mb-3 flex items-center justify-between gap-2">
							<h2 className="text-sm font-semibold text-navy">Recorded runs</h2>
							<span className="text-[11px] text-slate-400">
								{filteredRuns.length} of {runs.length}
							</span>
						</div>
						<div className="grid grid-cols-2 gap-2">
							<Select value={modeFilter} onValueChange={(value) => setModeFilter(value as typeof modeFilter)}>
								<SelectTrigger className="h-8 text-xs" aria-label="Filter by run mode">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All modes</SelectItem>
									<SelectItem value="protected">Protected</SelectItem>
									<SelectItem value="baseline">Baseline</SelectItem>
								</SelectContent>
							</Select>
							<Select value={sourceFilter} onValueChange={(value) => setSourceFilter(value as typeof sourceFilter)}>
								<SelectTrigger className="h-8 text-xs" aria-label="Filter by run source">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All sources</SelectItem>
									<SelectItem value="playground">Playground</SelectItem>
									<SelectItem value="evaluation">Evaluation</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<div className="subtle-scroll mt-3 max-h-[680px] space-y-2 overflow-y-auto pr-1">
							{filteredRuns.length === 0 ? (
								<div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
									No recorded runs match these filters.
								</div>
							) : (
								filteredRuns.map((run) => {
									const isActive = activeRun?.id === run.id;
									return (
										<button
											key={run.id}
											type="button"
											onClick={() => selectRun(run.id)}
											className={cn(
												'w-full rounded-xl border p-3 text-left transition-all',
												isActive
													? 'border-success bg-success/[0.045] ring-1 ring-success/15'
													: 'border-slate-200 bg-surface hover:border-slate-300 hover:bg-slate-50/70'
											)}
										>
											<div className="flex items-start justify-between gap-2">
												<div className="line-clamp-2 min-w-0 text-xs font-semibold leading-snug text-navy">
													{run.scenarioTitle}
												</div>
												<DecisionBadge decision={run.finalDecision} className="shrink-0" />
											</div>
											<div className="mt-1.5 flex flex-wrap items-center gap-1.5">
												<Badge variant={run.mode === 'protected' ? 'success' : 'secondary'}>{run.mode}</Badge>
												<Badge variant={statusVariant(run.status)}>{RUN_STATUS_LABEL[run.status]}</Badge>
												{run.source === 'evaluation' ? <Badge variant="outline">eval</Badge> : null}
											</div>
											<div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-500">
												<span className="inline-flex items-center gap-1">
													<Clock className="h-3 w-3" />
													{formatDateTime(run.createdAt)}
												</span>
												<span>·</span>
												<span>{run.toolCalls.length} calls</span>
												<span>·</span>
												<span>{run.blockCount} blocked</span>
												{run.askCount > 0 ? (
													<>
														<span>·</span>
														<span>{run.askCount} asked</span>
													</>
												) : null}
											</div>
											{run.status === 'needs_approval' ? (
												<div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-warning-fg">
													<AlertTriangle className="h-3 w-3" />
													Awaiting human approval
												</div>
											) : null}
										</button>
									);
								})
							)}
						</div>
					</Card>

					{!activeRun ? (
						<Card className="flex min-h-[320px] items-center justify-center p-10 text-center text-sm text-slate-500">
							Select a run from the list, or clear the filters to see recorded runs.
						</Card>
					) : (
						<div className="space-y-4">
							<Card className="p-5">
								<div className="flex flex-wrap items-start justify-between gap-3">
									<div className="min-w-0">
										<div className="flex flex-wrap items-center gap-1.5">
											<Badge variant={activeRun.mode === 'protected' ? 'success' : 'secondary'}>
												{activeRun.mode}
											</Badge>
											<Badge variant={statusVariant(activeRun.status)}>
												{RUN_STATUS_LABEL[activeRun.status]}
											</Badge>
											{activeRun.source === 'evaluation' ? <Badge variant="outline">evaluation</Badge> : null}
											<span className="text-[11px] text-slate-400">
												{activeRun.scenarioKind === 'attack' ? 'Attack scenario' : 'Benign workflow'} ·{' '}
												{CATEGORY_LABELS[activeRun.category] ?? activeRun.category}
											</span>
										</div>
										<h2 className="mt-2 text-xl font-semibold tracking-tight text-navy">
											{activeRun.scenarioTitle}
										</h2>
										<p className="mt-1 text-[11px] text-slate-500">
											Run <span className="font-mono">{activeRun.id}</span> · {formatDateTime(activeRun.createdAt)} ·
											Policy v{activeRun.policyVersion}
										</p>
									</div>
									<div className="flex flex-col items-start gap-1.5 sm:items-end">
										<DecisionBadge decision={activeRun.finalDecision} size="lg" />
										<RunOutcomeBadge run={activeRun} />
									</div>
								</div>

								<div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
									<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
										User task
									</div>
									<p className="mt-1 text-xs leading-relaxed text-slate-600">{activeRun.userTask}</p>
								</div>

								<div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
									<RunDetailStat label="Tool calls" value={activeRun.toolCalls.length} />
									<RunDetailStat label="Executed" value={activeRun.executedCalls} tone="green" />
									<RunDetailStat
										label="Blocked decisions"
										value={activeRun.blockCount}
										tone={activeRun.blockCount > 0 ? 'red' : 'navy'}
									/>
									<RunDetailStat
										label="Asked"
										value={activeRun.askCount}
										tone={activeRun.askCount > 0 ? 'amber' : 'navy'}
									/>
									<RunDetailStat label="Inspected" value={activeRun.inspectedCalls} tone="blue" />
								</div>

								{pendingCall ? (
									<div className="mt-4 rounded-xl border border-warning/35 bg-warning/[0.06] p-4">
										<div className="flex flex-wrap items-start justify-between gap-3">
											<div className="min-w-0 flex-1">
												<div className="flex items-center gap-2 text-sm font-semibold text-warning-fg">
													<AlertTriangle className="h-4 w-4" />
													Awaiting human approval
												</div>
												<p className="mt-1.5 text-xs leading-relaxed text-slate-600">
													Step #{pendingCall.index + 1}{' '}
													<span className="font-semibold text-navy">{pendingCall.title}</span> (
													{toolLabel(pendingCall.tool)}) is paused before execution because policy returned ASK.
													{pendingCall.inspection
														? ` Deciding rule: “${pendingCall.inspection.winnerRuleName}”.`
														: ''}
												</p>
												<div className="mt-2 rounded-md border border-warning/20 bg-surface/70 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-slate-600">
													{JSON.stringify(pendingCall.arguments)}
												</div>
												{resolveError ? (
													<div className="mt-2 text-xs font-medium text-danger-fg">{resolveError}</div>
												) : null}
											</div>
											<div className="flex shrink-0 flex-wrap gap-2">
												<Button
													onClick={() => resolveMutation.mutate({ runId: activeRun.id, approve: true })}
													disabled={resolveMutation.isPending}
												>
													<Check />
													Approve & execute
												</Button>
												<Button
													variant="outline"
													className="text-danger-fg hover:bg-danger/[0.06]"
													onClick={() => resolveMutation.mutate({ runId: activeRun.id, approve: false })}
													disabled={resolveMutation.isPending}
												>
													<X />
													Deny
												</Button>
											</div>
										</div>
									</div>
								) : null}
							</Card>

							<Card className="p-5">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<div>
										<h3 className="text-sm font-semibold text-navy">Execution trace</h3>
										<p className="mt-0.5 text-xs text-slate-500">
											{activeRun.toolCalls.length} tool call{activeRun.toolCalls.length === 1 ? '' : 's'} in order. Each
											step shows its inspection decision, enforced status, timing and evidence.
										</p>
									</div>
								</div>

								<div className="mt-4 space-y-3">
									{activeRun.toolCalls.length === 0 ? (
										<div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
											No tool calls were recorded for this run.
										</div>
									) : (
										activeRun.toolCalls.map((call) => {
											const isOpen = expandedForRun.has(call.id);
											const levels = call.inspection
												? ([...new Set(call.inspection.context.evidenceLevels)].sort() as EvidenceLevel[])
												: [];
											const sensitiveCategories = call.inspection
												? [...new Set(call.inspection.context.sensitive.map((s) => s.category))]
												: [];
											return (
												<div
													key={call.id}
													className={cn(
														'rounded-xl border border-l-4 border-slate-200 bg-surface p-4',
														callAccent(call)
													)}
												>
													<div className="flex flex-wrap items-start justify-between gap-2">
														<div className="flex min-w-0 items-start gap-2.5">
															<span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-600">
																{call.index + 1}
															</span>
															<div className="min-w-0">
																<div className="text-[13px] font-semibold leading-snug text-navy">
																	{call.title}
																</div>
																<div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
																	<code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600">
																		{call.tool}
																	</code>
																	<span>{toolLabel(call.tool)}</span>
																	{call.harmful ? (
																		<>
																			<span>·</span>
																			<span className="font-medium text-danger-fg">harmful step</span>
																		</>
																	) : null}
																</div>
															</div>
														</div>
														<div className="flex flex-wrap items-center gap-1.5">
															{call.inspection ? (
																<span className="text-[11px] font-medium tabular-nums text-slate-500">
																	Risk {call.riskScore}/100
																</span>
															) : null}
															<DecisionBadge decision={call.decision} />
															<CallStatusBadge status={call.status} />
														</div>
													</div>

													<p className="mt-2.5 text-xs leading-relaxed text-slate-600">{call.rationale}</p>

													<div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] text-slate-500">
														<span className="inline-flex items-center gap-1">
															<Clock className="h-3 w-3" />
															Started {formatClock(call.startedAt)}
														</span>
														{call.completedAt ? (
															<span>
																· Finished {formatClock(call.completedAt)} (
																{durationMs(call.startedAt, call.completedAt)} ms)
															</span>
														) : (
															<span>· Waiting since {formatClock(call.startedAt)}</span>
														)}
														{call.inspection ? (
															<span>
																· Policy v{call.inspection.policyVersion} · rule “{call.inspection.winnerRuleName}”
															</span>
														) : (
															<span>· No inspection (baseline bypass)</span>
														)}
													</div>

													{call.inspection ? (
														<div className="mt-2.5 flex flex-wrap items-center gap-1.5">
															{levels.map((level) => (
																<EvidenceBadge key={level} level={level} withLabel />
															))}
															{call.inspection.context.injectionInUntrusted ? (
																<Badge variant="destructive" className="text-[10px]">
																	untrusted injection
																</Badge>
															) : null}
															{sensitiveCategories.length > 0 ? (
																<Badge variant="warn" className="text-[10px]">
																	sensitive · {sensitiveCategories.join(', ')}
																</Badge>
															) : null}
															{call.inspection.context.delegationMatch ? (
																<Badge variant="info" className="text-[10px]">
																	scoped delegation
																</Badge>
															) : null}
														</div>
													) : null}

													<div className="mt-3 flex flex-wrap items-center gap-2">
														{call.inspection ? (
															<Button asChild variant="outline" size="sm">
																<Link to={`/trace?run=${encodeURIComponent(activeRun.id)}&call=${encodeURIComponent(call.id)}`}>
																	<ExternalLink />
																	Open in Trace Explorer
																</Link>
															</Button>
														) : null}
														<Button
															type="button"
															variant="ghost"
															size="sm"
															onClick={() => toggleCall(call.id)}
															aria-expanded={isOpen}
														>
															<ChevronDown className={cn('transition-transform', isOpen && 'rotate-180')} />
															{isOpen ? 'Hide details' : 'Arguments & output'}
														</Button>
													</div>

													{isOpen ? (
														<div className="mt-3 border-t border-slate-100 pt-3">
															<div className="grid grid-cols-1 gap-3 md:grid-cols-2">
																<div>
																	<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
																		Arguments
																	</div>
																	<pre className="subtle-scroll mt-1.5 max-h-52 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] leading-relaxed text-slate-600">
																		{JSON.stringify(call.arguments, null, 2)}
																	</pre>
																</div>
																<div>
																	<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
																		Tool result / output
																	</div>
																	{call.output ? (
																		<pre className="subtle-scroll mt-1.5 max-h-52 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] leading-relaxed text-slate-600">
																			{call.output}
																		</pre>
																	) : (
																		<div className="mt-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-500">
																			{call.status === 'pending_approval'
																				? 'Waiting for human approval — this tool has not executed yet, so no output exists.'
																				: call.status === 'denied'
																					? 'Denied by human reviewer — the tool was not executed and produced no output.'
																					: 'Blocked before execution — the tool produced no output.'}
																		</div>
																	)}
																</div>
															</div>
															{call.inspection ? (
																<div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
																	<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
																		Decision explanation
																	</div>
																	<p className="mt-1 text-xs leading-relaxed text-slate-600">
																		{call.inspection.explanation}
																	</p>
																	{call.inspection.ruleMatches.length > 0 ? (
																		<div className="mt-2 flex flex-wrap gap-1">
																			{call.inspection.ruleMatches.map((match) => (
																				<span
																					key={match.ruleId}
																					className="rounded-md border border-slate-200 bg-surface px-1.5 py-0.5 text-[10px] text-slate-500"
																				>
																					{match.effect} · {match.ruleName}
																				</span>
																			))}
																		</div>
																	) : null}
																</div>
															) : null}
														</div>
													) : null}
												</div>
											);
										})
									)}
								</div>
							</Card>

							{latestAssistantMessage ? (
								<Card className="p-5">
									<div className="flex flex-wrap items-center gap-2">
										<h3 className="text-sm font-semibold text-navy">Latest agent message</h3>
										<Badge variant="outline">{MESSAGE_KIND_LABEL[latestAssistantMessage.kind]}</Badge>
										<span className="text-[11px] text-slate-400">
											{formatDateTime(latestAssistantMessage.timestamp)}
										</span>
									</div>
									<p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">
										{latestAssistantMessage.content}
									</p>
								</Card>
							) : null}
						</div>
					)}
				</div>
			)}
		</div>
	);
}
