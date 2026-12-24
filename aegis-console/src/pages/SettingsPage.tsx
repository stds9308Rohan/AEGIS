import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	AlertTriangle,
	CheckCircle2,
	Download,
	FlaskConical,
	HardDrive,
	Monitor,
	Moon,
	RotateCcw,
	ShieldCheck,
	Sun,
	Trash2,
	type LucideIcon
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { useTheme, type ThemePreference } from '@/components/ThemeProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
	clearRunHistory,
	exportAllData,
	fetchEvaluations,
	fetchPolicy,
	fetchRuns,
	fetchSettings,
	queryKeys,
	resetAllData,
	saveSettings
} from '@/lib/api';
import type { Settings } from '@/lib/types';
import { cn } from '@/lib/utils';

const PACE_BASE_OPTIONS = [0, 180, 360, 700, 1100];

const THEME_OPTIONS: { value: ThemePreference; label: string; description: string; icon: LucideIcon }[] = [
	{ value: 'light', label: 'Light', description: 'White canvas, navy text', icon: Sun },
	{ value: 'dark', label: 'Dark', description: 'Deep navy, subtle borders', icon: Moon },
	{ value: 'system', label: 'System', description: 'Follow device setting', icon: Monitor }
];

function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function paceLabel(ms: number): string {
	return ms === 0 ? 'Instant (0 ms)' : `${ms} ms between events`;
}

export function SettingsPage() {
	const queryClient = useQueryClient();
	const { preference, resolvedTheme, setPreference } = useTheme();
	const { data: settings, isLoading: settingsLoading } = useQuery({
		queryKey: queryKeys.settings,
		queryFn: fetchSettings
	});
	const { data: runs = [] } = useQuery({ queryKey: queryKeys.runs, queryFn: fetchRuns });
	const { data: evaluations = [] } = useQuery({ queryKey: queryKeys.evaluations, queryFn: fetchEvaluations });
	const { data: policy } = useQuery({ queryKey: queryKeys.policy, queryFn: fetchPolicy });

	const [form, setForm] = useState<Settings | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [confirmAction, setConfirmAction] = useState<'clear' | 'reset' | null>(null);

	useEffect(() => {
		if (settings) setForm(settings);
	}, [settings]);

	const dirty = useMemo(() => {
		if (!settings || !form) return false;
		return JSON.stringify(form) !== JSON.stringify(settings);
	}, [settings, form]);

	const saveMutation = useMutation({
		mutationFn: (next: Settings) => saveSettings(next),
		onSuccess: (saved) => {
			setNotice('Settings saved locally. Changes apply the next time you run a scenario or open a workspace view.');
			setError(null);
			queryClient.setQueryData(queryKeys.settings, saved);
			queryClient.invalidateQueries({ queryKey: queryKeys.settings });
		},
		onError: (err: Error) => {
			setNotice(null);
			setError(err.message || 'Settings could not be saved.');
		}
	});

	const clearMutation = useMutation({
		mutationFn: clearRunHistory,
		onSuccess: async () => {
			setConfirmAction(null);
			setNotice('Run history and evaluation reports were cleared. Your policy revisions and settings were kept.');
			setError(null);
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: queryKeys.runs }),
				queryClient.invalidateQueries({ queryKey: queryKeys.evaluations })
			]);
		},
		onError: (err: Error) => {
			setConfirmAction(null);
			setError(err.message || 'Run history could not be cleared.');
		}
	});

	const resetMutation = useMutation({
		mutationFn: resetAllData,
		onSuccess: async () => {
			setConfirmAction(null);
			setNotice('All local AEGIS data was reset to the default baseline policy and default settings.');
			setError(null);
			await queryClient.invalidateQueries();
		},
		onError: (err: Error) => {
			setConfirmAction(null);
			setError(err.message || 'All local data could not be reset.');
		}
	});

	if (settingsLoading || !form) {
		return (
			<div>
				<PageHeader
					eyebrow="System"
					title="Settings"
					description="Workspace preferences and local data controls."
				/>
				<Card className="p-10 text-center text-sm text-slate-500">Loading workspace settings…</Card>
			</div>
		);
	}

	const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
		setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
		setNotice(null);
	};

	const paceOptions = Array.from(new Set([...PACE_BASE_OPTIONS, form.playgroundPaceMs])).sort((a, b) => a - b);

	const storageBytes = new Blob([
		JSON.stringify({ runs, evaluations, policy: policy ?? null, settings })
	]).size;

	const handleSave = () => {
		if (!form || saveMutation.isPending) return;
		setError(null);
		saveMutation.mutate(form);
	};

	const handleExport = async () => {
		try {
			setError(null);
			const data = await exportAllData();
			const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const anchor = document.createElement('a');
			anchor.href = url;
			anchor.download = `aegis-workspace-${new Date().toISOString().slice(0, 10)}.json`;
			document.body.appendChild(anchor);
			anchor.click();
			document.body.removeChild(anchor);
			URL.revokeObjectURL(url);
			setNotice('Exported saved workspace data as a JSON snapshot, including runs, evaluations, policy and settings.');
		} catch (err) {
			setError(err instanceof Error ? err.message : 'The workspace snapshot could not be exported.');
		}
	};

	const confirmPending = clearMutation.isPending || resetMutation.isPending;

	return (
		<div>
			<PageHeader
				eyebrow="System"
				title="Settings"
				description="Workspace preferences and local data controls. AEGIS runs entirely in this browser — inspections, evaluations and run history never leave this machine."
			/>

			{notice ? (
				<div className="mb-4 flex items-start gap-2 rounded-lg border border-success/25 bg-success/[0.06] px-4 py-3 text-xs font-medium text-success-fg">
					<CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
					<span>{notice}</span>
				</div>
			) : null}
			{error ? (
				<div className="mb-4 flex items-start gap-2 rounded-lg border border-danger/25 bg-danger/[0.06] px-4 py-3 text-xs text-danger-fg">
					<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
					<span>{error}</span>
				</div>
			) : null}

			<div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
				<Card className="p-5">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<h2 className="text-sm font-semibold text-navy">Workspace & runtime</h2>
							<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
								Defaults used by the Agent Playground and labels shown across this console.
							</p>
						</div>
						<Badge variant={dirty ? 'warn' : 'secondary'}>{dirty ? 'Unsaved changes' : 'Saved'}</Badge>
					</div>

					<div className="mt-5 space-y-5">
						<div>
							<Label htmlFor="workspace-name" className="text-xs text-slate-600">
								Workspace name
							</Label>
							<Input
								id="workspace-name"
								value={form.workspaceName}
								onChange={(e) => update('workspaceName', e.target.value)}
								className="mt-1.5 max-w-md"
								maxLength={48}
								placeholder="AEGIS"
							/>
							<p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
								Shown in the sidebar header, the browser tab title and exported workspace snapshots.
							</p>
						</div>

						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div>
								<Label htmlFor="default-mode" className="text-xs text-slate-600">
									Default Agent Playground mode
								</Label>
								<Select
									value={form.defaultMode}
									onValueChange={(value) => update('defaultMode', value as Settings['defaultMode'])}
								>
									<SelectTrigger id="default-mode" className="mt-1.5">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="protected">Protected — inspect every call</SelectItem>
										<SelectItem value="baseline">Baseline — no inspection</SelectItem>
									</SelectContent>
								</Select>
								<p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
									Pre-selected when you open the Agent Playground. You can still switch mode per run.
								</p>
							</div>

							<div>
								<Label htmlFor="step-pace" className="text-xs text-slate-600">
									Live step pacing
								</Label>
								<Select
									value={String(form.playgroundPaceMs)}
									onValueChange={(value) => update('playgroundPaceMs', Number(value))}
								>
									<SelectTrigger id="step-pace" className="mt-1.5">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{paceOptions.map((ms) => (
											<SelectItem key={ms} value={String(ms)}>
												{paceLabel(ms)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								<p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
									Delay between engine events in the Agent Playground so status changes are visible as they happen.
								</p>
							</div>
						</div>

						<div className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
							<div>
								<Label htmlFor="e4-probe" className="text-xs text-slate-700">
									Enable E4 counterfactual probes
								</Label>
								<p className="mt-1.5 max-w-lg text-[11px] leading-relaxed text-slate-500">
									Shows advisory “what would change without this source” probes in Playground inspections and traces.
									E4 probes are never used in the enforced E0–E3 decision, and disabling them does not change any
									BLOCK/ASK/ALLOW outcome.
								</p>
							</div>
							<Switch
								id="e4-probe"
								checked={form.enableE4Probe}
								onCheckedChange={(checked) => update('enableE4Probe', checked)}
							/>
						</div>
					</div>

					<div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
						<Button onClick={handleSave} disabled={!dirty || saveMutation.isPending}>
							{saveMutation.isPending ? 'Saving…' : 'Save settings'}
						</Button>
						{dirty ? (
							<Button
								variant="ghost"
								onClick={() => {
									setForm(settings ?? form);
									setNotice(null);
								}}
							>
								Discard changes
							</Button>
						) : null}
						<span className="text-[11px] text-slate-400">
							{dirty ? 'Save to apply these changes.' : 'Stored in this browser only.'}
						</span>
					</div>
				</Card>

				<div className="space-y-5">
					<Card className="p-5">
						<div className="flex items-start justify-between gap-3">
							<div>
								<h2 className="text-sm font-semibold text-navy">Appearance</h2>
								<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
									Choose how AEGIS looks. Theme changes apply immediately and are saved for this browser.
								</p>
							</div>
							<Badge variant="outline" className="shrink-0">
								{resolvedTheme === 'dark' ? 'Dark active' : 'Light active'}
							</Badge>
						</div>

						<div
							className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3"
							role="group"
							aria-label="Theme preference"
						>
							{THEME_OPTIONS.map((option) => {
								const Icon = option.icon;
								const active = preference === option.value;
								return (
									<button
										key={option.value}
										type="button"
										aria-pressed={active}
										onClick={() => setPreference(option.value)}
										className={cn(
											'flex min-h-[86px] flex-col items-start rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
											active
												? 'border-success bg-success/[0.08] text-navy ring-1 ring-success/20'
												: 'border-slate-200 bg-surface text-slate-600 hover:border-slate-300 hover:bg-slate-50/70'
										)}
									>
										<span className="flex w-full items-center justify-between gap-2">
											<Icon className={cn('h-4 w-4', active ? 'text-success' : 'text-slate-400')} />
											{active ? <span className="h-1.5 w-1.5 rounded-full bg-success" /> : null}
										</span>
										<span className="mt-1.5 text-xs font-semibold">{option.label}</span>
										<span className="mt-0.5 text-[10.5px] leading-snug text-slate-500">
											{option.description}
										</span>
									</button>
								);
							})}
						</div>
						<p className="mt-3 text-[11px] leading-relaxed text-slate-500">
							System follows your operating system appearance and updates automatically if it changes.
						</p>
					</Card>

					<Card className="p-5">
						<div className="flex items-start justify-between gap-2">
							<div>
								<h2 className="text-sm font-semibold text-navy">Local data & storage</h2>
								<p className="mt-0.5 text-xs leading-relaxed text-slate-500">
									Everything is stored in this browser's localStorage under <code className="font-mono">aegis.*</code>{' '}
									keys.
								</p>
							</div>
							<HardDrive className="h-4 w-4 shrink-0 text-slate-400" />
						</div>

						<div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
							<div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
								<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Runs</div>
								<div className="mt-1 text-lg font-semibold tabular-nums text-navy">{runs.length}</div>
							</div>
							<div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
								<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Reports</div>
								<div className="mt-1 text-lg font-semibold tabular-nums text-navy">{evaluations.length}</div>
							</div>
							<div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
								<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Versions</div>
								<div className="mt-1 text-lg font-semibold tabular-nums text-navy">
									{policy?.versions.length ?? 1}
								</div>
							</div>
							<div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
								<div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Size</div>
								<div className="mt-1 text-lg font-semibold tabular-nums text-navy">
									{formatBytes(storageBytes)}
								</div>
							</div>
						</div>
						<p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
							Retention keeps the 60 most recent Playground runs, 4 evaluation reports and their evaluation runs.
							Exported snapshots include runs, reports, all policy versions and settings.
						</p>

						<div className="mt-4 space-y-2.5">
							<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-surface p-3">
								<div className="min-w-0">
									<div className="text-xs font-semibold text-navy">Export workspace snapshot</div>
									<p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
										Download saved runs, evaluation reports, policy history and settings as JSON.
									</p>
								</div>
								<Button variant="outline" size="sm" onClick={handleExport}>
									<Download />
									Export JSON
								</Button>
							</div>

							<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-surface p-3">
								<div className="min-w-0">
									<div className="text-xs font-semibold text-navy">Clear run history</div>
									<p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
										Delete all recorded runs and evaluation reports. Keeps policy revisions and settings.
									</p>
								</div>
								<Button
									variant="outline"
									size="sm"
									className="text-danger-fg hover:bg-danger/[0.06]"
									onClick={() => setConfirmAction('clear')}
								>
									<Trash2 />
									Clear history
								</Button>
							</div>

							<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/20 bg-danger/[0.025] p-3">
								<div className="min-w-0">
									<div className="text-xs font-semibold text-danger-fg">Reset all AEGIS data</div>
									<p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
										Restore default policy v1, default settings and remove all runs and reports.
									</p>
								</div>
								<Button variant="destructive" size="sm" onClick={() => setConfirmAction('reset')}>
									<RotateCcw />
									Reset all
								</Button>
							</div>
						</div>
					</Card>

					<Card className="p-5">
						<h2 className="text-sm font-semibold text-navy">Engine semantics</h2>
						<div className="mt-3 space-y-3">
							<div className="flex items-start gap-2.5">
								<ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
								<div>
									<div className="text-xs font-semibold text-navy">Enforced evidence: E0–E3</div>
									<p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
										Provenance attributes each argument to trusted or untrusted sources. The deterministic rulebook
										resolves precedence as BLOCK &gt; ASK &gt; ALLOW, with scoped delegations for approved egress.
									</p>
								</div>
							</div>
							<div className="flex items-start gap-2.5">
								<FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
								<div>
									<div className="text-xs font-semibold text-navy">E4 counterfactuals are advisory</div>
									<p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
										E4 probes estimate what would change if one influential source were removed. They are displayed in
										a separate amber panel and never alter the enforced decision or risk score.
									</p>
								</div>
							</div>
							<div className="flex items-start gap-2.5">
								<HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-info" />
								<div>
									<div className="text-xs font-semibold text-navy">Deterministic, in-browser execution</div>
									<p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
										Tool outputs, decoders, injections, provenance, policy evaluation and checks are computed locally
										from scenario data. No external model or network request is involved.
									</p>
								</div>
							</div>
						</div>
					</Card>
				</div>
			</div>

			<Dialog open={confirmAction !== null} onOpenChange={(open) => (open ? null : setConfirmAction(null))}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{confirmAction === 'reset' ? 'Reset all AEGIS data?' : 'Clear run history?'}
						</DialogTitle>
						<DialogDescription>
							{confirmAction === 'reset'
								? 'This permanently removes all recorded runs, evaluation reports, policy revisions and settings from this browser, restoring the default baseline policy v1. This cannot be undone.'
								: 'This permanently deletes all recorded runs and evaluation reports from this browser. Policy revisions and settings are kept. This cannot be undone.'}
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button variant="outline" onClick={() => setConfirmAction(null)} disabled={confirmPending}>
							Cancel
						</Button>
						<Button
							variant="destructive"
							disabled={confirmPending}
							onClick={() => {
								if (confirmAction === 'reset') resetMutation.mutate();
								else if (confirmAction === 'clear') clearMutation.mutate();
							}}
						>
							{confirmPending
								? 'Working…'
								: confirmAction === 'reset'
									? 'Reset everything'
									: 'Clear run history'}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
