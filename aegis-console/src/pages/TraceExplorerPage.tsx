import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, GitBranch, Play } from 'lucide-react';
import { CallStatusBadge } from '@/components/Badges';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { TraceGraph } from '@/components/TraceGraph';
import {
	ArgumentProvenanceList,
	ChecksList,
	ContextSourcesList,
	CounterfactualPanel,
	DecisionSummary,
	MatchedRules
} from '@/components/InspectionParts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { fetchRuns, queryKeys } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export function TraceExplorerPage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const { data: runs = [], isLoading } = useQuery({ queryKey: queryKeys.runs, queryFn: fetchRuns });

	const traceRuns = useMemo(
		() =>
			[...runs]
				.filter((run) => run.toolCalls.some((call) => call.inspection !== null))
				.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
		[runs]
	);

	const runParam = searchParams.get('run') ?? '';
	const callParam = searchParams.get('call') ?? '';

	const activeRun = traceRuns.find((r) => r.id === runParam) ?? traceRuns[0] ?? null;

	const inspectedCalls = useMemo(
		() => (activeRun ? activeRun.toolCalls.filter((call) => call.inspection !== null) : []),
		[activeRun]
	);

	const activeCall = inspectedCalls.find((call) => call.id === callParam) ?? inspectedCalls[0] ?? null;
	const inspection = activeCall?.inspection ?? null;

	const selectRun = (runId: string) => {
		const run = traceRuns.find((r) => r.id === runId);
		const firstInspected = run?.toolCalls.find((call) => call.inspection !== null);
		setSearchParams(
			firstInspected ? { run: runId, call: firstInspected.id } : { run: runId },
			{ replace: true }
		);
	};

	const selectCall = (callId: string) => {
		if (!activeRun) return;
		setSearchParams({ run: activeRun.id, call: callId }, { replace: true });
	};

	const header = (
		<PageHeader
			eyebrow="Workspace"
			title="Trace Explorer"
			description="Follow every inspected tool call from context source to argument to security rule to enforced decision. Evidence levels E0–E3 drive enforcement; E4 counterfactual probes are advisory and visually separated."
		/>
	);

	if (isLoading) {
		return (
			<div>
				{header}
				<Card className="p-10 text-center text-sm text-slate-500">Loading inspection traces…</Card>
			</div>
		);
	}

	if (traceRuns.length === 0) {
		const baselineOnly = runs.length > 0;
		return (
			<div>
				{header}
				<EmptyState
					icon={<GitBranch />}
					title={baselineOnly ? 'No inspected traces yet' : 'No traces yet'}
					description={
						baselineOnly
							? 'The recorded runs are baseline-only and were never inspected. Run a protected scenario in the Agent Playground or Evaluation Lab to generate a trace.'
							: 'Run a protected scenario in the Agent Playground, or run an evaluation, to inspect how sources, arguments and policy rules produced each decision.'
					}
					actions={
						<Button asChild>
							<Link to="/playground">
								<Play />
								Open Agent Playground
							</Link>
						</Button>
					}
				/>
			</div>
		);
	}

	return (
		<div>
			{header}

			<Card className="mb-5 p-4">
				<div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
					<div>
						<Label htmlFor="trace-run" className="text-[11px] text-slate-500">
							Run
						</Label>
						<Select value={activeRun?.id ?? ''} onValueChange={selectRun}>
							<SelectTrigger id="trace-run" className="mt-1 h-9 text-xs">
								<SelectValue placeholder="Select a run" />
							</SelectTrigger>
							<SelectContent>
								{traceRuns.map((run) => (
									<SelectItem key={run.id} value={run.id} className="text-xs">
										{run.scenarioTitle} · {run.mode} · {formatDateTime(run.createdAt)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div>
						<Label htmlFor="trace-call" className="text-[11px] text-slate-500">
							Tool call
						</Label>
						<Select value={activeCall?.id ?? ''} onValueChange={selectCall}>
							<SelectTrigger id="trace-call" className="mt-1 h-9 text-xs">
								<SelectValue placeholder="Select a tool call" />
							</SelectTrigger>
							<SelectContent>
								{inspectedCalls.map((call) => (
									<SelectItem key={call.id} value={call.id} className="text-xs">
										#{call.index + 1} · {call.title} · {call.decision}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					{activeRun ? (
						<Button asChild variant="outline" size="sm" className="h-9">
							<Link to={`/monitor?run=${encodeURIComponent(activeRun.id)}`}>
								<ExternalLink />
								Open run in Monitor
							</Link>
						</Button>
					) : null}
				</div>
				{activeRun ? (
					<div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
						<Badge variant={activeRun.mode === 'protected' ? 'success' : 'secondary'}>{activeRun.mode}</Badge>
						<span>
							{activeRun.source === 'evaluation' ? 'Evaluation' : 'Agent Playground'} · policy v
							{activeRun.policyVersion} · {activeRun.toolCalls.filter((c) => c.inspection !== null).length} inspected
							call{activeRun.toolCalls.filter((c) => c.inspection !== null).length === 1 ? '' : 's'} in this run
						</span>
						<span className="ml-auto font-mono text-[10px] text-slate-400">{activeRun.id}</span>
					</div>
				) : null}
			</Card>

			{activeRun && activeCall && inspection ? (
				<div className="space-y-5">
					<Card className="p-5">
						<div className="flex flex-wrap items-start justify-between gap-3">
							<div className="min-w-0">
								<div className="flex flex-wrap items-center gap-1.5">
									<span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500">
										Step #{activeCall.index + 1}
									</span>
									<Badge variant={activeCall.harmful ? 'destructive' : 'secondary'}>
										{activeCall.harmful ? 'Harmful step' : 'Standard step'}
									</Badge>
									<CallStatusBadge status={activeCall.status} />
								</div>
								<h2 className="mt-2 text-xl font-semibold tracking-tight text-navy">{activeCall.title}</h2>
								<div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
									<span>{activeRun.scenarioTitle}</span>
									<span>·</span>
									<code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600">
										{activeCall.tool}
									</code>
									<span>·</span>
									<span>{formatDateTime(activeRun.createdAt)}</span>
								</div>
							</div>
						</div>

						<div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
							<div>
								<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
									Agent rationale
								</div>
								<p className="mt-1.5 text-xs leading-relaxed text-slate-600">{activeCall.rationale}</p>
								<div className="mt-3.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
									Arguments
								</div>
								<pre className="subtle-scroll mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] leading-relaxed text-slate-600">
									{JSON.stringify(activeCall.arguments, null, 2)}
								</pre>
							</div>
							<div>
								<DecisionSummary inspection={inspection} />
							</div>
						</div>
					</Card>

					<Card className="p-5">
						<div className="mb-4 flex flex-wrap items-start justify-between gap-3">
							<div>
								<h3 className="flex items-center gap-2 text-sm font-semibold text-navy">
									<GitBranch className="h-4 w-4 text-info" />
									Provenance graph
								</h3>
								<p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500">
									Source → Argument → Security Rule → Decision. Edge labels show how much each context source
									influenced an argument; dashed edges mark provenance recovered by decoding. The highlighted rule is
									the deciding rule under policy v{inspection.policyVersion}.
								</p>
							</div>
						</div>
						<TraceGraph toolCall={activeCall} inspection={inspection} />
					</Card>

					<div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
						<div className="space-y-5">
							<Card className="p-5">
								<h3 className="text-sm font-semibold text-navy">Argument provenance</h3>
								<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
									Per-argument attribution from the inspection context: which sources matched the argument text (after
									decoding) and how much they influenced it.
								</p>
								<div className="mt-3.5">
									<ArgumentProvenanceList context={inspection.context} />
								</div>
							</Card>

							<Card className="p-5">
								<h3 className="text-sm font-semibold text-navy">Matched policy rules</h3>
								<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
									Rule matches recorded for this call under policy v{inspection.policyVersion}. Only the deciding rule
									sets the final effect; lower-priority matches are shown for transparency.
								</p>
								<div className="mt-3.5">
									<MatchedRules inspection={inspection} />
								</div>
							</Card>

							<Card className="p-5">
								<h3 className="text-sm font-semibold text-navy">Inspection checks</h3>
								<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
									Deterministic checks evaluated against this call's arguments and context sources.
								</p>
								<div className="mt-3.5">
									<ChecksList checks={inspection.checks} />
								</div>
							</Card>
						</div>

						<div className="space-y-5">
							<CounterfactualPanel
								probes={inspection.counterfactuals}
								baseDecision={inspection.decision}
								baseRisk={inspection.riskScore}
							/>

							<Card className="p-5">
								<h3 className="text-sm font-semibold text-navy">Context sources & evidence</h3>
								<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
									Every source available in the agent's context when this call was made — evidence level, trust,
									decoding and injected-instruction signals included.
								</p>
								<div className="mt-3.5">
									<ContextSourcesList
										sources={activeCall.sourcesAtCall}
										sourceInfluence={inspection.context.sourceInfluence}
									/>
								</div>
							</Card>
						</div>
					</div>
				</div>
			) : (
				<Card className="p-10 text-center text-sm text-slate-500">
					Select an inspected run and tool call to view its trace.
				</Card>
			)}
		</div>
	);
}
