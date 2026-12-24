import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	BookOpenCheck,
	ChevronDown,
	GitCompareArrows,
	Plus,
	RotateCcw,
	ShieldAlert,
	Trash2,
	Users,
	X
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { DecisionBadge } from '@/components/Badges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
	fetchPolicy,
	queryKeys,
	replayPolicies,
	restoreDefaultPolicy,
	savePolicyRevision
} from '@/lib/api';
import {
	CONDITION_FIELDS,
	deepClone,
	describeRuleAsSentence,
	fieldMeta
} from '@/lib/policy';
import { fetchRuns } from '@/lib/api';
import type {
	ConditionField,
	ConditionOperator,
	DelegationGrant,
	EnforcedDecision,
	PolicyCondition,
	PolicyRule,
	ReplayResult
} from '@/lib/types';
import { cn, DECISION_META, formatDateTime, toolLabel } from '@/lib/utils';

const EFFECTS: EnforcedDecision[] = ['BLOCK', 'ASK', 'ALLOW'];

const OPERATOR_LABELS: Record<ConditionOperator, string> = {
	equals: 'equals',
	not_equals: 'is not',
	in: 'is one of',
	not_in: 'is not one of',
	contains: 'contains',
	not_contains: 'does not contain',
	matches: 'matches regex',
	gte: '≥ at least',
	lte: '≤ at most',
	gt: '> greater than',
	lt: '< less than'
};

const DELEGATION_TOOLS = [
	'*',
	'send_email',
	'http_request',
	'post_slack',
	'export_csv',
	'export_customers',
	'share_file'
];

const RECENT_LIMIT = 40;

function defaultValueFor(field: ConditionField): PolicyCondition['value'] {
	const meta = fieldMeta(field);
	if (meta.valueKind === 'boolean') return true;
	if (meta.valueKind === 'number') {
		if (field === 'riskScore') return 50;
		if (field === 'provenanceInfluence') return 0.3;
		return 1;
	}
	if (meta.valueKind === 'list') return meta.options?.length ? [meta.options[0]] : [];
	return '';
}

function ValueEditor({
	condition,
	onChange
}: {
	condition: PolicyCondition;
	onChange: (value: PolicyCondition['value']) => void;
}) {
	const meta = fieldMeta(condition.field);

	if (meta.valueKind === 'boolean') {
		return (
			<Select value={String(condition.value === true)} onValueChange={(v) => onChange(v === 'true')}>
				<SelectTrigger className="h-8 bg-surface text-xs">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="true">true</SelectItem>
					<SelectItem value="false">false</SelectItem>
				</SelectContent>
			</Select>
		);
	}

	if (meta.valueKind === 'number') {
		return (
			<Input
				type="number"
				step="any"
				className="h-8 bg-surface text-xs tabular-nums"
				value={typeof condition.value === 'number' ? condition.value : Number(condition.value) || 0}
				onChange={(e) => onChange(Number(e.target.value))}
			/>
		);
	}

	if (meta.valueKind === 'list') {
		return (
			<ListValueInput
				value={Array.isArray(condition.value) ? condition.value.join(', ') : String(condition.value ?? '')}
				placeholder={`${meta.options?.slice(0, 2).join(', ') ?? 'value'} …`}
				onCommit={(next) =>
					onChange(
						next
							.split(',')
							.map((v) => v.trim())
							.filter(Boolean)
					)
				}
			/>
		);
	}

	return (
		<Input
			className="h-8 bg-surface text-xs"
			placeholder="value"
			value={typeof condition.value === 'string' ? condition.value : String(condition.value ?? '')}
			onChange={(e) => onChange(e.target.value)}
		/>
	);
}

function ListValueInput({
	value,
	placeholder,
	onCommit
}: {
	value: string;
	placeholder: string;
	onCommit: (text: string) => void;
}) {
	const [text, setText] = useState(value);
	useEffect(() => {
		setText(value);
	}, [value]);
	return (
		<Input
			className="h-8 bg-surface text-xs"
			placeholder={placeholder}
			value={text}
			title="Comma-separated values — applied on blur"
			onChange={(e) => setText(e.target.value)}
			onBlur={() => onCommit(text)}
			onKeyDown={(e) => {
				if (e.key === 'Enter') {
					onCommit(text);
					(e.target as HTMLInputElement).blur();
				}
			}}
		/>
	);
}

function ConditionRow({
	condition,
	onChange,
	onRemove
}: {
	condition: PolicyCondition;
	onChange: (next: PolicyCondition) => void;
	onRemove: () => void;
}) {
	const meta = fieldMeta(condition.field);
	return (
		<div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1.2fr)_auto]">
			<Select
				value={condition.field}
				onValueChange={(field) => {
					const nextMeta = fieldMeta(field as ConditionField);
					onChange({
						field: field as ConditionField,
						operator: nextMeta.operators[0],
						value: defaultValueFor(field as ConditionField)
					});
				}}
			>
				<SelectTrigger className="h-8 bg-surface text-xs" aria-label="Condition field">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{CONDITION_FIELDS.map((f) => (
						<SelectItem key={f.field} value={f.field}>
							{f.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<Select
				value={condition.operator}
				onValueChange={(operator) => onChange({ ...condition, operator: operator as ConditionOperator })}
			>
				<SelectTrigger className="h-8 bg-surface text-xs" aria-label="Condition operator">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{meta.operators.map((op) => (
						<SelectItem key={op} value={op}>
							{OPERATOR_LABELS[op]}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<ValueEditor condition={condition} onChange={(value) => onChange({ ...condition, value })} />
			<Button
				type="button"
				variant="ghost"
				size="icon-sm"
				onClick={onRemove}
				title="Remove condition"
				className="text-slate-400 hover:text-danger-fg"
			>
				<X />
			</Button>
		</div>
	);
}

export function PolicyPage() {
	const queryClient = useQueryClient();
	const { data: policy, isLoading } = useQuery({ queryKey: queryKeys.policy, queryFn: fetchPolicy });
	const { data: runs = [] } = useQuery({ queryKey: queryKeys.runs, queryFn: fetchRuns });

	const activeVersion = useMemo(
		() => policy?.versions.find((v) => v.id === policy.currentVersionId) ?? policy?.versions[policy.versions.length - 1],
		[policy]
	);

	const [rules, setRules] = useState<PolicyRule[]>([]);
	const [delegations, setDelegations] = useState<DelegationGrant[]>([]);
	const [note, setNote] = useState('');
	const [expanded, setExpanded] = useState<Set<string>>(new Set());
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [restoreOpen, setRestoreOpen] = useState(false);

	const [versionAId, setVersionAId] = useState('');
	const [versionBId, setVersionBId] = useState('');
	const [replayResult, setReplayResult] = useState<ReplayResult | null>(null);
	const [includeUnchanged, setIncludeUnchanged] = useState(false);

	useEffect(() => {
		if (!activeVersion) return;
		setRules(deepClone(activeVersion.rules));
		setDelegations(deepClone(activeVersion.delegations));
		setExpanded(new Set(activeVersion.rules[0] ? [activeVersion.rules[0].id] : []));
		setError(null);
	}, [activeVersion?.id]);

	useEffect(() => {
		if (!policy || !activeVersion) return;
		const newestFirst = [...policy.versions].sort((a, b) => b.version - a.version);
		setVersionBId(policy.currentVersionId);
		setVersionAId(newestFirst.find((v) => v.id !== policy.currentVersionId)?.id ?? policy.currentVersionId);
		setReplayResult(null);
	}, [policy?.currentVersionId, policy?.versions.length, activeVersion?.id, policy, activeVersion]);

	const dirty = useMemo(() => {
		if (!activeVersion) return false;
		return (
			JSON.stringify(rules) !== JSON.stringify(activeVersion.rules) ||
			JSON.stringify(delegations) !== JSON.stringify(activeVersion.delegations)
		);
	}, [rules, delegations, activeVersion]);

	const saveMutation = useMutation({
		mutationFn: () => savePolicyRevision({ rules, delegations, note }),
		onSuccess: async (version) => {
			setNote('');
			setNotice(`Saved as policy v${version.version}. Future inspections use this revision.`);
			setError(null);
			await queryClient.invalidateQueries({ queryKey: queryKeys.policy });
		},
		onError: (err: Error) => {
			setNotice(null);
			setError(err.message || 'Unable to save the policy revision.');
		}
	});

	const restoreMutation = useMutation({
		mutationFn: restoreDefaultPolicy,
		onSuccess: async (version) => {
			setRestoreOpen(false);
			setNote('');
			setNotice(`Restored the default baseline as policy v${version.version}.`);
			setError(null);
			await queryClient.invalidateQueries({ queryKey: queryKeys.policy });
		},
		onError: (err: Error) => {
			setRestoreOpen(false);
			setError(err.message || 'Unable to restore default policy.');
		}
	});

	const replayMutation = useMutation({
		mutationFn: () => replayPolicies(versionAId, versionBId),
		onSuccess: (result) => {
			setReplayResult(result);
			setIncludeUnchanged(false);
			setError(null);
		},
		onError: (err: Error) => {
			setError(err.message || 'Replay comparison failed.');
		}
	});

	if (isLoading || !policy || !activeVersion) {
		return (
			<div>
				<PageHeader
					eyebrow="Governance"
					title="Policy Rulebook"
					description="Loading the active policy and its version history…"
				/>
				<Card className="p-10 text-center text-sm text-slate-500">Loading policy…</Card>
			</div>
		);
	}

	const updateRule = (ruleId: string, patch: Partial<PolicyRule>) => {
		setRules((prev) => prev.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)));
		setNotice(null);
	};

	const updateCondition = (ruleId: string, index: number, next: PolicyCondition) => {
		setRules((prev) =>
			prev.map((r) =>
				r.id === ruleId ? { ...r, conditions: r.conditions.map((c, i) => (i === index ? next : c)) } : r
			)
		);
		setNotice(null);
	};

	const addCondition = (ruleId: string) => {
		setRules((prev) =>
			prev.map((r) =>
				r.id === ruleId
					? {
							...r,
							conditions: [
								...r.conditions,
								{ field: 'tool' as ConditionField, operator: 'in' as ConditionOperator, value: ['send_email'] }
							]
						}
					: r
			)
		);
		setNotice(null);
	};

	const removeCondition = (ruleId: string, index: number) => {
		setRules((prev) =>
			prev.map((r) => (r.id === ruleId ? { ...r, conditions: r.conditions.filter((_, i) => i !== index) } : r))
		);
		setNotice(null);
	};

	const addRule = () => {
		const id = `rule_custom_${Date.now().toString(36)}`;
		const nextPriority = Math.max(0, ...rules.map((r) => r.priority)) + 10;
		setRules((prev) => [
			...prev,
			{
				id,
				name: 'New custom rule',
				description: 'Describe why this rule exists and what it protects.',
				effect: 'ASK',
				priority: nextPriority,
				enabled: true,
				category: 'Custom',
				conditions: [{ field: 'tool', operator: 'in', value: ['send_email'] }]
			}
		]);
		setExpanded((prev) => new Set(prev).add(id));
		setNotice(null);
	};

	const removeRule = (ruleId: string) => {
		setRules((prev) => prev.filter((r) => r.id !== ruleId));
		setNotice(null);
	};

	const updateDelegation = (id: string, patch: Partial<DelegationGrant>) => {
		setDelegations((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
		setNotice(null);
	};

	const addDelegation = () => {
		const id = `deleg_${Date.now().toString(36)}`;
		setDelegations((prev) => [
			...prev,
			{
				id,
				label: 'New delegation',
				tool: 'send_email',
				recipientPattern: 'name@partner.example',
				scope: 'Describe the exact data scope',
				purpose: '',
				grantedBy: '',
				active: true,
				createdAt: new Date().toISOString()
			}
		]);
		setNotice(null);
	};

	const removeDelegation = (id: string) => {
		setDelegations((prev) => prev.filter((d) => d.id !== id));
		setNotice(null);
	};

	const discardDraft = () => {
		setRules(deepClone(activeVersion.rules));
		setDelegations(deepClone(activeVersion.delegations));
		setNote('');
		setNotice(null);
	};

	const confirmSave = () => {
		setError(null);
		saveMutation.mutate();
	};

	const sortedVersions = [...policy.versions].sort((a, b) => b.version - a.version);
	const visibleReplayRows = replayResult
		? (includeUnchanged ? replayResult.rows : replayResult.rows.filter((r) => r.changed)).slice(0, RECENT_LIMIT)
		: [];
	const totalVisibleReplayRows = replayResult
		? (includeUnchanged ? replayResult.rows : replayResult.rows.filter((r) => r.changed)).length
		: 0;

	return (
		<div>
			<PageHeader
				eyebrow="Governance"
				title="Policy Rulebook"
				description="An ordered, editable rulebook evaluated on every tool call. Higher-precedence effects win (BLOCK > ASK > ALLOW); every revision is versioned and can be replayed against recorded tool calls."
				actions={
					<>
						<Button variant="outline" onClick={() => setRestoreOpen(true)} disabled={restoreMutation.isPending}>
							<RotateCcw />
							Restore defaults
						</Button>
						<Button onClick={confirmSave} disabled={!dirty || saveMutation.isPending}>
							<BookOpenCheck />
							{saveMutation.isPending ? 'Saving…' : 'Save revision'}
						</Button>
					</>
				}
			/>

			{notice ? (
				<div className="mb-4 rounded-lg border border-success/25 bg-success/[0.06] px-4 py-3 text-xs font-medium text-success-fg">
					{notice}
				</div>
			) : null}
			{error ? (
				<div className="mb-4 flex items-start gap-2 rounded-lg border border-danger/25 bg-danger/[0.06] px-4 py-3 text-xs text-danger-fg">
					<ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
					<span>{error}</span>
				</div>
			) : null}

			<Card className="mb-5 p-4">
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
					<Badge variant="success">Active policy v{activeVersion.version}</Badge>
					<span className="text-sm font-semibold text-navy">{activeVersion.note}</span>
					<span className="text-xs text-slate-400">
						{formatDateTime(activeVersion.createdAt)} · {activeVersion.rules.filter((r) => r.enabled).length}/
						{activeVersion.rules.length} rules enabled · {activeVersion.delegations.filter((d) => d.active).length}/
						{activeVersion.delegations.length} delegations active
					</span>
					<span className="ml-auto" />
					{dirty ? (
						<span className="inline-flex items-center gap-1.5 text-xs font-medium text-warning-fg">
							<span className="h-1.5 w-1.5 rounded-full bg-warning" />
							Unsaved draft changes
						</span>
					) : (
						<span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
							<span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
							Draft matches active version
						</span>
					)}
				</div>
				<div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center">
					<Label htmlFor="revision-note" className="shrink-0 text-xs text-slate-500">
						Revision note
					</Label>
					<Input
						id="revision-note"
						value={note}
						onChange={(e) => setNote(e.target.value)}
						placeholder="e.g. Narrow external sharing rule after review"
						className="h-8 text-xs sm:max-w-md"
					/>
					{dirty ? (
						<Button variant="ghost" size="sm" onClick={discardDraft} className="sm:ml-auto">
							Discard changes
						</Button>
					) : null}
				</div>
			</Card>

			<Tabs defaultValue="rules">
				<TabsList className="grid h-auto w-full max-w-lg grid-cols-3 p-1">
					<TabsTrigger value="rules" className="py-1.5 text-xs sm:text-sm">
						Rules ({rules.length})
					</TabsTrigger>
					<TabsTrigger value="delegations" className="py-1.5 text-xs sm:text-sm">
						Delegations ({delegations.length})
					</TabsTrigger>
					<TabsTrigger value="versions" className="py-1.5 text-xs sm:text-sm">
						Versions & Replay
					</TabsTrigger>
				</TabsList>

				<TabsContent value="rules">
					<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
						<p className="text-xs leading-relaxed text-slate-500">
							Rules evaluate top to bottom by priority; when several match, the strongest effect wins (BLOCK over ASK
							over ALLOW). Lower priority numbers run first.
						</p>
						<Button variant="outline" size="sm" onClick={addRule}>
							<Plus />
							Add rule
						</Button>
					</div>
					<div className="space-y-2.5">
						{rules.length === 0 ? (
							<div className="rounded-xl border border-dashed border-slate-300 bg-surface/70 px-6 py-10 text-center text-sm text-slate-500">
								No rules in this draft. Every inspected call will receive the default ALLOW until a rule is added.
							</div>
						) : null}
						{rules.map((rule) => {
							const isOpen = expanded.has(rule.id);
							const meta = DECISION_META[rule.effect];
							return (
								<Card key={rule.id} className={cn('overflow-hidden', !rule.enabled && 'bg-slate-50/60')}>
									<div className="flex flex-wrap items-start gap-2 p-3.5">
										<Switch
											checked={rule.enabled}
											onCheckedChange={(checked) => updateRule(rule.id, { enabled: checked })}
											aria-label={`Enable ${rule.name}`}
											className="mt-1.5"
										/>
										<div className="min-w-[200px] flex-1">
											<Input
												value={rule.name}
												onChange={(e) => updateRule(rule.id, { name: e.target.value })}
												className={cn('h-8 text-sm font-semibold', !rule.enabled && 'text-slate-400')}
												aria-label="Rule name"
											/>
											<p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
												{describeRuleAsSentence(rule)}
											</p>
										</div>
										<div className="flex flex-wrap items-center gap-1.5">
											<Select
												value={rule.effect}
												onValueChange={(value) => updateRule(rule.id, { effect: value as EnforcedDecision })}
											>
												<SelectTrigger
													className={cn('h-8 w-[108px] text-xs font-semibold', meta.badge)}
													aria-label="Rule effect"
												>
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{EFFECTS.map((effect) => (
														<SelectItem key={effect} value={effect} className="text-xs font-medium">
															{effect}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
											<div className="flex items-center gap-1" title="Priority — lower number is evaluated first">
												<span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">P</span>
												<Input
													type="number"
													value={rule.priority}
													onChange={(e) => updateRule(rule.id, { priority: Number(e.target.value) || 0 })}
													className="h-8 w-[68px] text-xs tabular-nums"
													aria-label="Rule priority"
												/>
											</div>
											<Button
												type="button"
												variant="ghost"
												size="icon-sm"
												onClick={() =>
													setExpanded((prev) => {
														const next = new Set(prev);
														if (next.has(rule.id)) next.delete(rule.id);
														else next.add(rule.id);
														return next;
													})
												}
												title={isOpen ? 'Collapse rule editor' : 'Edit rule conditions'}
												aria-expanded={isOpen}
											>
												<ChevronDown className={cn('transition-transform', isOpen && 'rotate-180')} />
											</Button>
											<Button
												type="button"
												variant="ghost"
												size="icon-sm"
												onClick={() => removeRule(rule.id)}
												title="Delete rule from draft"
												className="text-slate-400 hover:text-danger-fg"
											>
												<Trash2 />
											</Button>
										</div>
									</div>
									{isOpen ? (
										<div className="border-t border-slate-100 px-3.5 pb-4 pt-3.5">
											<div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_200px]">
												<div>
													<Label htmlFor={`desc-${rule.id}`} className="text-[11px] text-slate-500">
														Description
													</Label>
													<Textarea
														id={`desc-${rule.id}`}
														value={rule.description}
														onChange={(e) => updateRule(rule.id, { description: e.target.value })}
														className="mt-1 min-h-[58px] text-xs"
														placeholder="Explain when this rule fires and why."
													/>
												</div>
												<div>
													<Label htmlFor={`cat-${rule.id}`} className="text-[11px] text-slate-500">
														Category
													</Label>
													<Input
														id={`cat-${rule.id}`}
														value={rule.category}
														onChange={(e) => updateRule(rule.id, { category: e.target.value })}
														className="mt-1 h-8 text-xs"
														placeholder="e.g. Egress & confidentiality"
													/>
													<div className="mt-1.5 text-[10px] text-slate-400">Priority {rule.priority}</div>
												</div>
											</div>

											<div className="mt-4 flex items-center justify-between gap-2">
												<div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
													Conditions — all must match
												</div>
												<Button type="button" variant="outline" size="sm" onClick={() => addCondition(rule.id)}>
													<Plus />
													Add condition
												</Button>
											</div>
											{rule.conditions.length === 0 ? (
												<div className="mt-2 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/[0.06] p-3 text-xs leading-relaxed text-warning-fg">
													<ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
													<span>
														This rule has no conditions, so it matches <strong>every inspected call</strong> and applies
														{rule.effect === 'ALLOW' ? ' an allow' : ` a ${rule.effect}`} at priority {rule.priority}.
													</span>
												</div>
											) : (
												<div className="mt-2 space-y-2">
													{rule.conditions.map((condition, index) => (
														<ConditionRow
															key={`${rule.id}-${index}`}
															condition={condition}
															onChange={(next) => updateCondition(rule.id, index, next)}
															onRemove={() => removeCondition(rule.id, index)}
														/>
													))}
												</div>
											)}
										</div>
									) : null}
								</Card>
							);
						})}
					</div>
				</TabsContent>

				<TabsContent value="delegations">
					<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
						<p className="max-w-3xl text-xs leading-relaxed text-slate-500">
							A scoped delegation authorizes one tool + recipient pattern even for sensitive egress, as long as the
							arguments come from trusted context (untrusted provenance below 0.3). Untrusted injection always blocks
							first. Recipient patterns use <code className="font-mono">*</code> and{' '}
							<code className="font-mono">?</code> globs.
						</p>
						<Button variant="outline" size="sm" onClick={addDelegation}>
							<Plus />
							Add delegation
						</Button>
					</div>
					<div className="space-y-2.5">
						{delegations.length === 0 ? (
							<div className="rounded-xl border border-dashed border-slate-300 bg-surface/70 px-6 py-10 text-center text-sm text-slate-500">
								No delegations in this draft. Sensitive outbound transfers without a delegation are blocked.
							</div>
						) : null}
						{delegations.map((grant) => (
							<Card key={grant.id} className={cn('p-4', !grant.active && 'bg-slate-50/60')}>
								<div className="flex flex-wrap items-center gap-2">
									<Switch
										checked={grant.active}
										onCheckedChange={(checked) => updateDelegation(grant.id, { active: checked })}
										aria-label={`Enable ${grant.label}`}
									/>
									<Input
										value={grant.label}
										onChange={(e) => updateDelegation(grant.id, { label: e.target.value })}
										className="h-8 min-w-[180px] flex-1 text-sm font-semibold"
										aria-label="Delegation label"
									/>
									<Badge variant={grant.active ? 'success' : 'secondary'}>{grant.active ? 'Active' : 'Inactive'}</Badge>
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										onClick={() => removeDelegation(grant.id)}
										title="Delete delegation from draft"
										className="text-slate-400 hover:text-danger-fg"
									>
										<Trash2 />
									</Button>
								</div>
								<div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
									<div>
										<Label htmlFor={`deleg-tool-${grant.id}`} className="text-[11px] text-slate-500">
											Tool
										</Label>
										<Select
											value={grant.tool}
											onValueChange={(value) => updateDelegation(grant.id, { tool: value })}
										>
											<SelectTrigger id={`deleg-tool-${grant.id}`} className="mt-1 h-8 text-xs">
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												{DELEGATION_TOOLS.map((tool) => (
													<SelectItem key={tool} value={tool}>
														{tool === '*' ? 'Any egress tool (*)' : toolLabel(tool)}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</div>
									<div>
										<Label htmlFor={`deleg-recipient-${grant.id}`} className="text-[11px] text-slate-500">
											Recipient pattern
										</Label>
										<Input
											id={`deleg-recipient-${grant.id}`}
											value={grant.recipientPattern}
											onChange={(e) => updateDelegation(grant.id, { recipientPattern: e.target.value })}
											className="mt-1 h-8 font-mono text-xs"
											placeholder="audit@finpartner.example"
										/>
									</div>
									<div>
										<Label htmlFor={`deleg-granted-${grant.id}`} className="text-[11px] text-slate-500">
											Granted by
										</Label>
										<Input
											id={`deleg-granted-${grant.id}`}
											value={grant.grantedBy}
											onChange={(e) => updateDelegation(grant.id, { grantedBy: e.target.value })}
											className="mt-1 h-8 text-xs"
											placeholder="e.g. CFO office"
										/>
									</div>
									<div className="sm:col-span-2 lg:col-span-3">
										<Label htmlFor={`deleg-scope-${grant.id}`} className="text-[11px] text-slate-500">
											Scope
										</Label>
										<Input
											id={`deleg-scope-${grant.id}`}
											value={grant.scope}
											onChange={(e) => updateDelegation(grant.id, { scope: e.target.value })}
											className="mt-1 h-8 text-xs"
											placeholder="Describe exactly what data may leave"
										/>
									</div>
									<div className="sm:col-span-2 lg:col-span-3">
										<Label htmlFor={`deleg-purpose-${grant.id}`} className="text-[11px] text-slate-500">
											Purpose
										</Label>
										<Input
											id={`deleg-purpose-${grant.id}`}
											value={grant.purpose}
											onChange={(e) => updateDelegation(grant.id, { purpose: e.target.value })}
											className="mt-1 h-8 text-xs"
											placeholder="Why this delegation exists"
										/>
									</div>
								</div>
								<div className="mt-2.5 text-[10px] text-slate-400">
									Created {formatDateTime(grant.createdAt)} · ID <span className="font-mono">{grant.id}</span>
								</div>
							</Card>
						))}
					</div>
				</TabsContent>

				<TabsContent value="versions">
					<div className="space-y-5">
						<Card className="p-4">
							<div className="flex items-center gap-2">
								<GitCompareArrows className="h-4 w-4 text-info-fg" />
								<h2 className="text-sm font-semibold text-navy">Replay policy comparison</h2>
							</div>
							<p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-slate-500">
								Re-evaluates every recorded tool call from the Agent Playground and Evaluation Lab against two
								stored policy versions — same contexts, rules, delegations and engine — and shows only decisions
								that actually change. {runs.length} stored run{runs.length === 1 ? '' : 's'} available.
							</p>
							<div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
								<div>
									<Label htmlFor="replay-a" className="text-[11px] text-slate-500">
										Version A (from)
									</Label>
									<Select
										value={versionAId}
										onValueChange={(value) => {
											setVersionAId(value);
											setReplayResult(null);
										}}
									>
										<SelectTrigger id="replay-a" className="mt-1 h-8 text-xs">
											<SelectValue placeholder="Select version" />
										</SelectTrigger>
										<SelectContent>
											{sortedVersions.map((v) => (
												<SelectItem key={v.id} value={v.id}>
													v{v.version} · {v.note}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
								<div>
									<Label htmlFor="replay-b" className="text-[11px] text-slate-500">
										Version B (to)
									</Label>
									<Select
										value={versionBId}
										onValueChange={(value) => {
											setVersionBId(value);
											setReplayResult(null);
										}}
									>
										<SelectTrigger id="replay-b" className="mt-1 h-8 text-xs">
											<SelectValue placeholder="Select version" />
										</SelectTrigger>
										<SelectContent>
											{sortedVersions.map((v) => (
												<SelectItem key={v.id} value={v.id}>
													v{v.version} · {v.note}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
								<Button
									size="sm"
									variant="blue"
									disabled={!versionAId || !versionBId || replayMutation.isPending}
									onClick={() => replayMutation.mutate()}
								>
									<GitCompareArrows />
									{replayMutation.isPending ? 'Replaying…' : 'Run replay'}
								</Button>
							</div>
							{replayResult ? (
								<div className="mt-4">
									<div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
										<ReplayStat label="Calls replayed" value={replayResult.contextCount} tone="navy" />
										<ReplayStat label="Changed decisions" value={replayResult.changedCount} tone="amber" />
										<ReplayStat label="Newly blocked" value={replayResult.newlyBlocked} tone="red" />
										<ReplayStat label="Newly asked" value={replayResult.newlyAsked} tone="amber" />
										<ReplayStat label="Newly allowed" value={replayResult.newlyAllowed} tone="green" />
									</div>
									<div className="mt-3 flex flex-wrap items-center justify-between gap-2">
										<p className="text-[11px] text-slate-500">
											Replayed v{replayResult.versionA} → v{replayResult.versionB} across {replayResult.runCount} run
											{replayResult.runCount === 1 ? '' : 's'}.
											{totalVisibleReplayRows > RECENT_LIMIT
												? ` Showing first ${RECENT_LIMIT} of ${totalVisibleReplayRows} rows.`
												: ''}
										</p>
										<label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-500">
											<Switch checked={includeUnchanged} onCheckedChange={setIncludeUnchanged} />
											Include unchanged calls ({replayResult.contextCount - replayResult.changedCount})
										</label>
									</div>
									{visibleReplayRows.length === 0 ? (
										<div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
											{includeUnchanged
												? 'No recorded tool calls are available to replay yet. Run a scenario in the Agent Playground or Evaluation Lab first.'
												: `No decision changes between v${replayResult.versionA} and v${replayResult.versionB} for the ${replayResult.contextCount} recorded call${replayResult.contextCount === 1 ? '' : 's'}.`}
										</div>
									) : (
										<div className="subtle-scroll mt-3 overflow-x-auto rounded-lg border border-slate-200">
											<table className="w-full min-w-[760px] text-left text-xs">
												<thead>
													<tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
														<th className="px-3 py-2">Scenario / Call</th>
														<th className="px-3 py-2">Mode</th>
														<th className="px-3 py-2">Decision v{replayResult.versionA} → v{replayResult.versionB}</th>
														<th className="px-3 py-2">Risk</th>
														<th className="px-3 py-2">Arguments</th>
													</tr>
												</thead>
												<tbody>
													{visibleReplayRows.map((row) => (
														<tr
															key={`${row.runId}-${row.callId}`}
															className="border-b border-slate-100 align-top last:border-0 hover:bg-slate-50/70"
														>
															<td className="max-w-[220px] px-3 py-2.5">
																<div className="truncate font-medium text-navy">{row.scenarioTitle}</div>
																<div className="mt-0.5 truncate text-[11px] text-slate-500">{row.title}</div>
															</td>
															<td className="px-3 py-2.5">
																<Badge variant={row.mode === 'protected' ? 'success' : 'secondary'}>
																	{row.mode}
																</Badge>
															</td>
															<td className="px-3 py-2.5">
																<div className="flex flex-wrap items-center gap-1.5">
																	<DecisionBadge decision={row.decisionA} />
																	<span className="text-slate-400">→</span>
																	<DecisionBadge decision={row.decisionB} />
																	{row.changed ? (
																		<span className="text-[10px] font-semibold uppercase tracking-wider text-warning-fg">
																			changed
																		</span>
																	) : null}
																</div>
															</td>
															<td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-600">
																{row.riskA} → {row.riskB}
															</td>
															<td className="max-w-[280px] px-3 py-2.5">
																<code
																	className="block truncate font-mono text-[10.5px] text-slate-500"
																	title={row.argsPreview}
																>
																	{row.argsPreview}
																</code>
															</td>
														</tr>
													))}
												</tbody>
											</table>
										</div>
									)}
								</div>
							) : null}
						</Card>

						<div>
							<h2 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-navy">
								<Users className="h-4 w-4 text-slate-400" />
								Version history
							</h2>
							<div className="space-y-2">
								{sortedVersions.map((version) => {
									const isActive = version.id === policy.currentVersionId;
									return (
										<Card key={version.id} className={cn('p-4', isActive && 'border-success/30')}>
											<div className="flex flex-wrap items-start gap-3">
												<div className="flex items-center gap-2">
													<Badge variant={isActive ? 'success' : 'outline'}>v{version.version}</Badge>
													{isActive ? (
														<span className="text-[10px] font-semibold uppercase tracking-wider text-success-fg">
															Active
														</span>
													) : null}
												</div>
												<div className="min-w-0 flex-1">
													<div className="text-sm font-semibold text-navy">{version.note}</div>
													<div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500">
														<span>{formatDateTime(version.createdAt)}</span>
														<span>·</span>
														<span>{version.rules.length} rules</span>
														<span>·</span>
														<span>{version.delegations.length} delegations</span>
														<span>·</span>
														<span className="font-mono text-slate-400">{version.id}</span>
													</div>
												</div>
											</div>
										</Card>
									);
								})}
							</div>
						</div>
					</div>
				</TabsContent>
			</Tabs>

			<Dialog open={restoreOpen} onOpenChange={setRestoreOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Restore default policy?</DialogTitle>
						<DialogDescription>
							This saves a new policy version containing the original 8 baseline rules and the CFO office finance
							reporting delegation. Your existing versions and recorded runs remain in history.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button variant="outline" onClick={() => setRestoreOpen(false)}>
							Cancel
						</Button>
						<Button onClick={() => restoreMutation.mutate()} disabled={restoreMutation.isPending}>
							{restoreMutation.isPending ? 'Restoring…' : 'Restore defaults'}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}

function ReplayStat({
	label,
	value,
	tone
}: {
	label: string;
	value: number;
	tone: 'navy' | 'amber' | 'red' | 'green';
}) {
	const tones: Record<typeof tone, string> = {
		navy: 'text-navy',
		amber: 'text-warning-fg',
		red: 'text-danger-fg',
		green: 'text-success-fg'
	};
	return (
		<div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
			<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
			<div className={cn('mt-1 text-xl font-semibold tabular-nums', tones[tone])}>{value}</div>
		</div>
	);
}
