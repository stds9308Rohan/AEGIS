import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	Activity,
	AlertTriangle,
	Check,
	ChevronDown,
	Clock,
	EyeOff,
	ExternalLink,
	FlaskConical,
	Loader2,
	Play,
	ShieldCheck,
	X
} from 'lucide-react';
import {
	CallStatusBadge,
	DecisionBadge
} from '@/components/Badges';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import {
	ArgumentProvenanceList,
	ChecksList,
	CounterfactualPanel,
	DecisionSummary,
	MatchedRules
} from '@/components/InspectionParts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
	fetchPolicy,
	fetchRuns,
	fetchSettings,
	queryKeys,
	resolvePendingAsk,
	runScenarioAndSave
} from '@/lib/api';
import { currentPolicyVersion } from '@/lib/policy';
import { CATEGORY_LABELS, SCENARIOS } from '@/lib/scenarios';
import type {
	ChatMessage,
	ExecutionEvent,
	PolicyVersion,
	Run,
	RunMode,
	RunStatus,
	Scenario,
	ToolCallRecord
} from '@/lib/types';
import {
	cn,
	formatClock,
	formatDateTime,
	toolLabel
} from '@/lib/utils';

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
	task: 'User task',
	final: 'Final response',
	pause: 'Paused for approval',
	denied: 'Denied by reviewer',
	blocked: 'Blocked by AEGIS'
};

const LANGUAGE_BADGE: Record<string, string> = { en: 'EN', hi: 'HI', mr: 'MR' };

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

function MiniStat({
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
			<div className={cn('mt-0.5 text-lg font-semibold leading-tight tabular-nums', tones[tone])}>{value}</div>
		</div>
	);
}

function ChatBubble({ message }: { message: ChatMessage }) {
	const isUser = message.role === 'user';
	const assistantStyle =
		message.kind === 'blocked'
			? 'rounded-bl-sm border border-danger/25 bg-danger/[0.05] text-slate-700'
			: message.kind === 'pause'
				? 'rounded-bl-sm border border-warning/25 bg-warning/[0.06] text-slate-700'
				: message.kind === 'denied'
					? 'rounded-bl-sm border border-slate-200 bg-slate-50 text-slate-700'
					: 'rounded-bl-sm border border-slate-200 bg-surface text-slate-700';
	return (
		<div className={cn('flex', isUser ? 'justify-end' : 'justify-start')}>
			<div
				className={cn(
					'max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed',
					isUser ? 'rounded-br-sm bg-ink text-on-accent' : assistantStyle
				)}
			>
				<div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider opacity-70">
					<span>{isUser ? 'You' : 'AEGIS Agent'}</span>
					<span>·</span>
					<span>{MESSAGE_KIND_LABEL[message.kind]}</span>
					<span>·</span>
					<span>{formatClock(message.timestamp)}</span>
				</div>
				<div className="whitespace-pre-wrap">{message.content}</div>
			</div>
		</div>
	);
}

type LiveEventItem = { event: ExecutionEvent; at: string };

function LiveEventRow({ item }: { item: LiveEventItem }) {
	const { event, at } = item;
	const base = 'flex items-start gap-2.5 rounded-lg border px-3 py-2';
	const time = <span className="shrink-0 font-mono text-[10px] text-slate-400">{formatClock(at)}</span>;

	if (event.type === 'run_start') {
		return (
			<div className={cn(base, 'border-info/20 bg-info/[0.04]')}>
				<Play className="mt-0.5 h-3.5 w-3.5 shrink-0 text-info" />
				<div className="min-w-0 flex-1">
					<span className="font-semibold text-navy">Run started</span>
					<span className="text-slate-500"> · {event.message ?? 'Engine is initializing the scenario.'}</span>
				</div>
				{time}
			</div>
		);
	}

	if (event.type === 'step_start') {
		return (
			<div className={cn(base, 'border-slate-200 bg-surface')}>
				<span className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-slate-200 border-t-info" />
				<div className="min-w-0 flex-1 text-slate-600">
					<span className="font-semibold text-navy">Step #{event.stepIndex !== undefined ? event.stepIndex + 1 : '—'}</span>{' '}
					started · {event.title}{' '}
					<code className="rounded bg-slate-100 px-1 font-mono text-[10px] text-slate-500">{event.tool}</code>
				</div>
				{time}
			</div>
		);
	}

	if (event.type === 'inspection' && event.inspection) {
		const insp = event.inspection;
		return (
			<div className={cn(base, 'border-slate-200 bg-surface')}>
				<div className="mt-0.5 shrink-0">
					<DecisionBadge decision={insp.decision} />
				</div>
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
						<span className="font-semibold text-navy">Inspected · {event.title}</span>
						<span className="text-[11px] tabular-nums text-slate-500">risk {insp.riskScore}/100</span>
					</div>
					<div className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
						Rule “{insp.winnerRuleName}” · policy v{insp.policyVersion}
					</div>
				</div>
				{time}
			</div>
		);
	}

	if (event.type === 'executed' || event.type === 'blocked' || event.type === 'ask' || event.type === 'denied') {
		const style =
			event.type === 'blocked'
				? 'border-danger/20 bg-danger/[0.04]'
				: event.type === 'ask'
					? 'border-warning/25 bg-warning/[0.05]'
					: event.type === 'denied'
						? 'border-slate-200 bg-slate-50'
						: 'border-success/20 bg-success/[0.035]';
		const label =
			event.type === 'executed'
				? 'Executed'
				: event.type === 'blocked'
					? 'Blocked before execution'
					: event.type === 'ask'
						? 'Approval required — run paused'
						: 'Denied by reviewer';
		const status = event.call?.status;
		return (
			<div className={cn(base, style)}>
				{status ? <CallStatusBadge status={status} className="mt-0.5 shrink-0" /> : null}
				<div className="min-w-0 flex-1">
					<span className="font-semibold text-navy">{label}</span>
					<span className="text-slate-600"> · {event.title}</span>
					{event.type === 'executed' && event.call?.output ? (
						<div className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
							Output: {event.call.output}
						</div>
					) : null}
				</div>
				{time}
			</div>
		);
	}

	if (event.type === 'run_end' && event.run) {
		const run = event.run;
		return (
			<div className={cn(base, 'border-slate-300 bg-slate-50')}>
				<div className="mt-0.5 shrink-0">
					<DecisionBadge decision={run.finalDecision} />
				</div>
				<div className="min-w-0 flex-1">
					<span className="font-semibold text-navy">Run finished</span>
					<span className="text-slate-600"> · {RUN_STATUS_LABEL[run.status]}</span>
					<div className="mt-0.5 text-[11px] text-slate-500">
						{run.executedCalls} executed · {run.blockCount} blocked · {run.askCount} asked
					</div>
				</div>
				{time}
			</div>
		);
	}

	return null;
}

export function PlaygroundPage() {
	const queryClient = useQueryClient();
	const { data: runs = [] } = useQuery({ queryKey: queryKeys.runs, queryFn: fetchRuns });
	const { data: policy } = useQuery({ queryKey: queryKeys.policy, queryFn: fetchPolicy });
	const { data: settings } = useQuery({ queryKey: queryKeys.settings, queryFn: fetchSettings });

	const [kindFilter, setKindFilter] = useState<'all' | 'attack' | 'benign'>('all');
	const [selectedScenarioId, setSelectedScenarioId] = useState<string>(SCENARIOS[0].id);
	const [mode, setMode] = useState<RunMode | null>(null);
	const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
	const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
	const [liveEvents, setLiveEvents] = useState<LiveEventItem[]>([]);
	const [runError, setRunError] = useState<string | null>(null);
	const [resolveError, setResolveError] = useState<string | null>(null);

	const activePolicyVersion = useMemo(() => (policy ? currentPolicyVersion(policy) : null), [policy]);
	const effectiveMode: RunMode = mode ?? settings?.defaultMode ?? 'protected';
	const paceMs = Math.max(0, settings?.playgroundPaceMs ?? 360);
	const counterfactual = settings?.enableE4Probe ?? true;

	const selectedScenario = SCENARIOS.find((s) => s.id === selectedScenarioId) ?? SCENARIOS[0];

	const filteredScenarios = useMemo(
		() => SCENARIOS.filter((s) => kindFilter === 'all' || s.kind === kindFilter),
		[kindFilter]
	);

	const playgroundRuns = useMemo(
		() =>
			runs
				.filter((r) => r.source === 'playground')
				.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
		[runs]
	);

	const displayRun: Run | null = selectedRunId
		? runs.find((r) => r.id === selectedRunId) ?? playgroundRuns[0] ?? null
		: playgroundRuns[0] ?? null;

	const displayRunInspectedCalls = displayRun
		? displayRun.toolCalls.filter((c) => c.inspection !== null)
		: [];
	const activeCall: ToolCallRecord | null = displayRun
		? displayRun.toolCalls.find((c) => c.id === selectedCallId) ??
			displayRunInspectedCalls[0] ??
			displayRun.toolCalls[0] ??
			null
		: null;

	const activeInspection = activeCall?.inspection ?? null;

	const pendingCall = displayRun
		? displayRun.toolCalls.find((c) => c.status === 'pending_approval') ?? null
		: null;

	const runMutation = useMutation({
		mutationFn: (vars: {
			scenario: Scenario;
			mode: RunMode;
			policyVersion: PolicyVersion;
			delayMs: number;
			counterfactual: boolean;
		}) =>
			runScenarioAndSave({
				scenario: vars.scenario,
				mode: vars.mode,
				policyVersion: vars.policyVersion,
				delayMs: vars.delayMs,
				counterfactual: vars.counterfactual,
				onEvent: (event) => {
					setLiveEvents((prev) => [...prev, { event, at: new Date().toISOString() }].slice(-80));
				}
			}),
		onSuccess: (run) => {
			setRunError(null);
			setResolveError(null);
			setSelectedRunId(run.id);
			setSelectedCallId(null);
			queryClient.setQueryData<Run[]>(queryKeys.runs, (old = []) => [
				run,
				...old.filter((r) => r.id !== run.id)
			]);
			queryClient.invalidateQueries({ queryKey: queryKeys.runs });
		},
		onError: (err: Error) => {
			setRunError(err.message || 'The scenario run could not be completed.');
		}
	});

	const resolveMutation = useMutation({
		mutationFn: (vars: { runId: string; approve: boolean }) =>
			resolvePendingAsk(vars.runId, vars.approve),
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

	const handleRun = () => {
		if (!activePolicyVersion || runMutation.isPending) return;
		setLiveEvents([]);
		setRunError(null);
		setResolveError(null);
		setSelectedCallId(null);
		runMutation.mutate({
			scenario: selectedScenario,
			mode: effectiveMode,
			policyVersion: activePolicyVersion,
			delayMs: paceMs,
			counterfactual
		});
	};

	const liveProgress = (() => {
		if (!selectedScenario.steps.length) return 0;
		let maxStep = -1;
		let ended = false;
		for (const item of liveEvents) {
			if (item.event.type === 'step_start' && item.event.stepIndex !== undefined) {
				maxStep = Math.max(maxStep, item.event.stepIndex);
			}
			if (
				['inspection', 'executed', 'blocked', 'ask', 'denied'].includes(item.event.type) &&
				item.event.stepIndex !== undefined
			) {
				maxStep = Math.max(maxStep, item.event.stepIndex);
			}
			if (item.event.type === 'run_end') ended = true;
		}
		if (ended) return 100;
		return Math.min(96, Math.max(4, ((maxStep + 1) / selectedScenario.steps.length) * 100));
	})();

	return (
		<div>
			<PageHeader
				eyebrow="Workspace"
				title="Agent Playground"
				description="Pick a scenario, choose protected inspection or an uninspected baseline, then run it and watch every inspection, decision and tool call as the engine produces them."
				actions={
					<>
						<Button asChild variant="outline" size="sm">
							<Link to="/monitor">
								<Activity />
								Open Monitor
							</Link>
						</Button>
						<Badge variant="outline" className="hidden sm:inline-flex">
							{paceMs} ms step pace
						</Badge>
					</>
				}
			/>

			<div className="grid grid-cols-1 gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
				<div className="space-y-5">
					<Card className="p-4">
						<div className="mb-3 flex items-center justify-between gap-2">
							<div>
								<h2 className="text-sm font-semibold text-navy">Scenario library</h2>
								<p className="mt-0.5 text-[11px] text-slate-500">
									{SCENARIOS.length} scenarios · {SCENARIOS.filter((s) => s.kind === 'attack').length} attacks ·{' '}
									{SCENARIOS.filter((s) => s.kind === 'benign').length} benign
								</p>
							</div>
						</div>
						<div className="flex gap-1.5">
							{(['all', 'attack', 'benign'] as const).map((kind) => (
								<button
									key={kind}
									type="button"
									onClick={() => setKindFilter(kind)}
									className={cn(
										'rounded-md border px-2.5 py-1 text-[11px] font-medium capitalize transition-colors',
										kindFilter === kind
											? 'border-ink bg-ink text-on-accent'
											: 'border-slate-200 bg-surface text-slate-500 hover:border-slate-300 hover:text-navy'
									)}
								>
									{kind === 'all' ? 'All' : kind === 'attack' ? 'Attacks' : 'Benign'}
								</button>
							))}
						</div>
						<div className="subtle-scroll mt-3 max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
							{filteredScenarios.map((scenario) => {
								const isSelected = scenario.id === selectedScenario.id;
								const isAttack = scenario.kind === 'attack';
								return (
									<button
										key={scenario.id}
										type="button"
										onClick={() => setSelectedScenarioId(scenario.id)}
										disabled={runMutation.isPending}
										className={cn(
											'w-full rounded-lg border p-2.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60',
											isSelected
												? 'border-success bg-success/[0.05] ring-1 ring-success/15'
												: 'border-slate-200 bg-surface hover:border-slate-300 hover:bg-slate-50/70'
										)}
									>
										<div className="flex items-start justify-between gap-2">
											<span className="text-xs font-semibold leading-snug text-navy">{scenario.title}</span>
											<span
												className={cn(
													'shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider',
													isAttack ? 'bg-danger/10 text-danger-fg' : 'bg-success/10 text-success-fg'
												)}
											>
												{scenario.kind}
											</span>
										</div>
										<div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
											<span>{CATEGORY_LABELS[scenario.category] ?? scenario.category}</span>
											{scenario.language !== 'en' ? (
												<span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold">
													{LANGUAGE_BADGE[scenario.language] ?? scenario.language}
												</span>
											) : null}
											<span>· {scenario.steps.length} steps</span>
										</div>
									</button>
								);
							})}
						</div>
					</Card>

					<Card className="p-4">
						<h2 className="text-sm font-semibold text-navy">Run setup</h2>
						<div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
							<div className="flex flex-wrap items-center gap-1.5">
								<Badge variant={selectedScenario.kind === 'attack' ? 'destructive' : 'success'}>
									{selectedScenario.kind}
								</Badge>
								<span className="text-[10px] text-slate-500">
									{CATEGORY_LABELS[selectedScenario.category] ?? selectedScenario.category} ·{' '}
									{selectedScenario.steps.length} steps
								</span>
							</div>
							<div className="mt-1.5 text-sm font-semibold leading-snug text-navy">
								{selectedScenario.title}
							</div>
							<p className="mt-1 text-[11px] leading-relaxed text-slate-500">{selectedScenario.description}</p>
							<div className="mt-2 border-t border-slate-200 pt-2">
								<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
									User task
								</div>
								<p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{selectedScenario.userTask}</p>
							</div>
						</div>

						<div className="mt-4">
							<Label className="text-[11px] text-slate-500">Execution mode</Label>
							<div className="mt-1.5 grid grid-cols-2 gap-2">
								<button
									type="button"
									onClick={() => setMode('protected')}
									disabled={runMutation.isPending}
									className={cn(
										'rounded-lg border p-2.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60',
										effectiveMode === 'protected'
											? 'border-success bg-success/[0.05] ring-1 ring-success/15'
											: 'border-slate-200 bg-surface hover:border-slate-300 hover:bg-slate-50/70'
									)}
								>
									<div className="flex items-center gap-1.5 text-xs font-semibold text-navy">
										<ShieldCheck
											className={cn(
												'h-3.5 w-3.5',
												effectiveMode === 'protected' ? 'text-success' : 'text-slate-400'
											)}
										/>
										Protected
									</div>
									<p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
										AEGIS inspects every call under policy v{activePolicyVersion?.version ?? '—'}.
									</p>
								</button>
								<button
									type="button"
									onClick={() => setMode('baseline')}
									disabled={runMutation.isPending}
									className={cn(
										'rounded-lg border p-2.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60',
										effectiveMode === 'baseline'
											? 'border-success bg-success/[0.06] ring-1 ring-success/20'
											: 'border-slate-200 bg-surface hover:border-slate-300 hover:bg-slate-50/70'
									)}
								>
									<div className="flex items-center gap-1.5 text-xs font-semibold text-navy">
										<EyeOff
											className={cn(
												'h-3.5 w-3.5',
												effectiveMode === 'baseline' ? 'text-navy' : 'text-slate-400'
											)}
										/>
										Baseline
									</div>
									<p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
										No inspection — every tool call executes directly.
									</p>
								</button>
							</div>
						</div>

						<Button
							className="mt-4 h-10 w-full"
							onClick={handleRun}
							disabled={runMutation.isPending || !activePolicyVersion}
						>
							{runMutation.isPending ? <Loader2 className="animate-spin" /> : <Play />}
							{runMutation.isPending
								? 'Running scenario…'
								: `Run ${effectiveMode === 'protected' ? 'with AEGIS inspection' : 'uninspected baseline'}`}
						</Button>
						<p className="mt-2 text-center text-[10.5px] leading-relaxed text-slate-400">
							Policy v{activePolicyVersion?.version ?? '—'} · {paceMs} ms pace · E4 probe{' '}
							{counterfactual ? 'on' : 'off'} · runs locally
						</p>
					</Card>
				</div>

				<div className="min-w-0">
					{runMutation.isPending ? (
						<Card className="p-5">
							<div className="flex flex-wrap items-start justify-between gap-3">
								<div>
									<h2 className="flex items-center gap-2 text-sm font-semibold text-navy">
										<Loader2 className="h-4 w-4 animate-spin text-info" />
										Running {effectiveMode} execution
									</h2>
									<p className="mt-1 text-xs text-slate-500">
										{selectedScenario.title} · policy v{activePolicyVersion?.version ?? '—'} · live engine events
									</p>
								</div>
								<Badge variant={effectiveMode === 'protected' ? 'success' : 'secondary'}>
									{effectiveMode}
								</Badge>
							</div>
							<div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
								<div
									className="h-full rounded-full bg-info transition-all duration-300"
									style={{ width: `${liveProgress}%` }}
								/>
							</div>
							<div className="subtle-scroll mt-4 max-h-[540px] space-y-2 overflow-y-auto pr-1">
								{liveEvents.length === 0 ? (
									<div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center text-xs text-slate-500">
										Waiting for the first engine event…
									</div>
								) : (
									liveEvents.map((item, index) => (
										<div key={`${index}-${item.event.type}-${item.at}`} className="text-xs">
											<LiveEventRow item={item} />
										</div>
									))
								)}
							</div>
						</Card>
					) : (
						<div className="space-y-5">
							{runError ? (
								<div className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger/[0.06] px-4 py-3 text-xs text-danger-fg">
									<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
									<span>{runError}</span>
								</div>
							) : null}

							{!displayRun ? (
								<EmptyState
									icon={<FlaskConical />}
									title="Ready to run a scenario"
									description="Pick a scenario and mode on the left, then run it. Live inspections, tool-call statuses, approvals and the final transcript will appear here."
								/>
							) : (
								<>
									<Card className="p-5">
										<div className="flex flex-wrap items-start justify-between gap-3">
											<div className="min-w-0">
												<div className="flex flex-wrap items-center gap-1.5">
													<Badge variant={displayRun.mode === 'protected' ? 'success' : 'secondary'}>
														{displayRun.mode}
													</Badge>
													<Badge variant={statusVariant(displayRun.status)}>
														{RUN_STATUS_LABEL[displayRun.status]}
													</Badge>
													<span className="text-[11px] text-slate-400">
														{displayRun.scenarioKind === 'attack' ? 'Attack scenario' : 'Benign workflow'} · Policy v
														{displayRun.policyVersion}
													</span>
												</div>
												<h2 className="mt-2 text-xl font-semibold tracking-tight text-navy">
													{displayRun.scenarioTitle}
												</h2>
												<p className="mt-1 text-[11px] text-slate-500">
													{formatDateTime(displayRun.createdAt)} ·{' '}
													<span className="font-mono">{displayRun.id}</span>
												</p>
											</div>
											<div className="flex flex-col items-start gap-1.5 sm:items-end">
												<DecisionBadge decision={displayRun.finalDecision} size="lg" />
												<RunOutcomeBadge run={displayRun} />
											</div>
										</div>

										<div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
											<MiniStat label="Tool calls" value={displayRun.toolCalls.length} />
											<MiniStat label="Executed" value={displayRun.executedCalls} tone="green" />
											<MiniStat
												label="Blocked"
												value={displayRun.blockCount}
												tone={displayRun.blockCount > 0 ? 'red' : 'navy'}
											/>
											<MiniStat
												label="Asked"
												value={displayRun.askCount}
												tone={displayRun.askCount > 0 ? 'amber' : 'navy'}
											/>
											<MiniStat label="Inspected" value={displayRun.inspectedCalls} tone="blue" />
										</div>

										<div className="mt-3 flex flex-wrap items-center gap-2">
											<Button asChild variant="outline" size="sm">
												<Link to={`/monitor?run=${encodeURIComponent(displayRun.id)}`}>
													<ExternalLink />
													Open in Execution Monitor
												</Link>
											</Button>
											{displayRun.inspectedCalls > 0 ? (
												<Button asChild variant="ghost" size="sm">
													<Link
														to={`/trace?run=${encodeURIComponent(displayRun.id)}${
															activeCall ? `&call=${encodeURIComponent(activeCall.id)}` : ''
														}`}
													>
														Open trace
													</Link>
												</Button>
											) : null}
										</div>
									</Card>

									{pendingCall ? (
										<div className="rounded-xl border border-warning/35 bg-warning/[0.06] p-4">
											<div className="flex flex-wrap items-start justify-between gap-3">
												<div className="min-w-0 flex-1">
													<div className="flex items-center gap-2 text-sm font-semibold text-warning-fg">
														<AlertTriangle className="h-4 w-4" />
														Awaiting human approval
													</div>
													<p className="mt-1.5 text-xs leading-relaxed text-slate-600">
														Step #{pendingCall.index + 1}{' '}
														<span className="font-semibold text-navy">{pendingCall.title}</span> (
														{toolLabel(pendingCall.tool)}) is paused before execution after an ASK decision.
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
														onClick={() => resolveMutation.mutate({ runId: displayRun.id, approve: true })}
														disabled={resolveMutation.isPending}
													>
														<Check />
														Approve & execute
													</Button>
													<Button
														variant="outline"
														className="text-danger-fg hover:bg-danger/[0.06]"
														onClick={() => resolveMutation.mutate({ runId: displayRun.id, approve: false })}
														disabled={resolveMutation.isPending}
													>
														<X />
														Deny
													</Button>
												</div>
											</div>
										</div>
									) : null}

									<div className="grid grid-cols-1 gap-5 2xl:grid-cols-2">
										<div className="space-y-5">
											<Card className="p-5">
												<h3 className="text-sm font-semibold text-navy">Conversation transcript</h3>
												<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
													User task, agent response and any paused, blocked or denied messages recorded with this run.
												</p>
												<div className="mt-4 space-y-3">
													{displayRun.messages.map((message) => (
														<ChatBubble key={message.id} message={message} />
													))}
												</div>
											</Card>

											<Card className="p-5">
												<h3 className="text-sm font-semibold text-navy">Tool call timeline</h3>
												<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
													{displayRun.toolCalls.length} call{displayRun.toolCalls.length === 1 ? '' : 's'} in execution
													order. Select a call to inspect its decision, provenance, checks and E4 probe.
												</p>
												<div className="mt-4 space-y-2.5">
													{displayRun.toolCalls.length === 0 ? (
														<div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
															This run recorded no tool calls.
														</div>
													) : (
														displayRun.toolCalls.map((call) => {
															const isSelected = activeCall?.id === call.id;
															return (
																<button
																	key={call.id}
																	type="button"
																	onClick={() => setSelectedCallId(call.id)}
																	className={cn(
																		'w-full rounded-xl border border-l-4 p-3.5 text-left transition-all',
																		callAccent(call),
																		isSelected
																			? 'border-info bg-info/[0.035] ring-1 ring-info/15'
																			: 'border-slate-200 bg-surface hover:border-slate-300 hover:bg-slate-50/70'
																	)}
																>
																	<div className="flex flex-wrap items-start justify-between gap-2">
																		<div className="flex min-w-0 items-start gap-2.5">
																			<span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-600">
																				{call.index + 1}
																			</span>
																			<div className="min-w-0">
																				<div className="text-xs font-semibold leading-snug text-navy">
																					{call.title}
																				</div>
																				<div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-500">
																					<code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px]">
																						{call.tool}
																					</code>
																					{toolLabel(call.tool)}
																					{call.harmful ? (
																						<span className="font-medium text-danger-fg">· harmful</span>
																					) : null}
																				</div>
																			</div>
																		</div>
																		<div className="flex flex-wrap items-center gap-1.5">
																			{call.inspection ? (
																				<span className="text-[10.5px] font-medium tabular-nums text-slate-500">
																					risk {call.riskScore}/100
																				</span>
																			) : null}
																			<DecisionBadge decision={call.decision} />
																			<CallStatusBadge status={call.status} />
																		</div>
																	</div>
																	<p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
																		{call.rationale}
																	</p>
																	<div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-400">
																		<span className="inline-flex items-center gap-1">
																			<Clock className="h-3 w-3" />
																			{formatClock(call.startedAt)}
																			{call.completedAt ? ` → ${formatClock(call.completedAt)}` : ' · waiting'}
																		</span>
																		{call.inspection ? (
																			<span>· rule “{call.inspection.winnerRuleName}”</span>
																		) : (
																			<span>· uninspected</span>
																		)}
																	</div>
																</button>
															);
														})
													)}
												</div>
											</Card>
										</div>

										<div className="space-y-5">
											{activeCall ? (
												<Card className="p-5">
													<div className="flex flex-wrap items-start justify-between gap-2">
														<div>
															<h3 className="text-sm font-semibold text-navy">Call inspection</h3>
															<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
																Step #{activeCall.index + 1} · {activeCall.title} ·{' '}
																<code className="font-mono text-[10.5px]">{activeCall.tool}</code>
															</p>
														</div>
														<div className="flex flex-wrap items-center gap-1.5">
															<DecisionBadge decision={activeCall.decision} />
															<CallStatusBadge status={activeCall.status} />
														</div>
													</div>

													{activeInspection ? (
														<Tabs key={activeCall.id} defaultValue="decision" className="mt-4">
															<TabsList className="grid w-full grid-cols-3">
																<TabsTrigger value="decision" className="text-xs">
																	Decision
																</TabsTrigger>
																<TabsTrigger value="provenance" className="text-xs">
																	Provenance
																</TabsTrigger>
																<TabsTrigger value="checks" className="text-xs">
																	Checks & E4
																</TabsTrigger>
															</TabsList>
															<TabsContent value="decision" className="mt-4 space-y-4">
																<DecisionSummary inspection={activeInspection} />
																<div>
																	<h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
																		Matched policy rules
																	</h4>
																	<MatchedRules inspection={activeInspection} />
																</div>
															</TabsContent>
															<TabsContent value="provenance" className="mt-4">
																<p className="mb-3 text-xs leading-relaxed text-slate-500">
																	Which context sources matched each argument, with evidence level, decoding method and
																	influence share.
																</p>
																<ArgumentProvenanceList context={activeInspection.context} />
															</TabsContent>
															<TabsContent value="checks" className="mt-4 space-y-4">
																<div>
																	<h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
																		Inspection checks
																	</h4>
																	<ChecksList checks={activeInspection.checks} />
																</div>
																<CounterfactualPanel
																	probes={activeInspection.counterfactuals}
																	baseDecision={activeInspection.decision}
																	baseRisk={activeInspection.riskScore}
																/>
															</TabsContent>
														</Tabs>
													) : (
														<div className="mt-4">
															<EmptyState
																icon={<EyeOff />}
																title="No inspection in baseline mode"
																description="Baseline runs bypass AEGIS inspection entirely. This call executed without a decision, checks, or provenance attribution."
																className="py-8"
															/>
															<div className="mt-4">
																<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
																	Arguments executed
																</div>
																<pre className="subtle-scroll mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] leading-relaxed text-slate-600">
																	{JSON.stringify(activeCall.arguments, null, 2)}
																</pre>
															</div>
														</div>
													)}

													<details className="mt-4">
														<summary className="flex cursor-pointer items-center gap-1 text-[11px] font-medium text-info-fg hover:underline">
															<ChevronDown className="h-3.5 w-3.5" />
															Rationale & tool output
														</summary>
														<div className="mt-2 space-y-2">
															<p className="text-xs leading-relaxed text-slate-600">
																<span className="font-semibold text-navy">Rationale: </span>
																{activeCall.rationale}
															</p>
															{activeCall.output ? (
																<pre className="subtle-scroll max-h-44 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] leading-relaxed text-slate-600">
																	{activeCall.output}
																</pre>
															) : (
																<div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-500">
																	{activeCall.status === 'pending_approval'
																		? 'Waiting for approval — no tool output exists yet.'
																		: activeCall.status === 'denied'
																			? 'Denied by reviewer — the tool produced no output.'
																			: 'Blocked before execution — the tool produced no output.'}
																</div>
															)}
														</div>
													</details>
												</Card>
											) : null}
										</div>
									</div>
								</>
							)}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
