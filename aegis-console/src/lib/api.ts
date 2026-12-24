import { currentPolicyVersion } from './policy';
import { executeScenario, resolveAskRun } from './engine';
import type { ExecuteOptions } from './engine';
import { runEvaluation } from './evaluation';
import { replayPolicyComparison } from './replay';
import { getScenarioById } from './scenarios';
import { storage } from './storage';
import type {
	DelegationGrant,
	EvaluationReport,
	PolicyRule,
	PolicyState,
	PolicyVersion,
	ReplayResult,
	Run,
	Scenario,
	Settings
} from './types';

export const queryKeys = {
	runs: ['runs'] as const,
	run: (id: string) => ['runs', id] as const,
	policy: ['policy'] as const,
	evaluations: ['evaluations'] as const,
	settings: ['settings'] as const
};

export async function fetchRuns(): Promise<Run[]> {
	return storage.getRuns();
}

export async function fetchRun(id: string): Promise<Run | null> {
	return storage.getRun(id) ?? null;
}

export async function fetchPolicy(): Promise<PolicyState> {
	return storage.getPolicy();
}

export async function fetchEvaluations(): Promise<EvaluationReport[]> {
	return storage.getEvaluations();
}

export async function fetchSettings(): Promise<Settings> {
	return storage.getSettings();
}

export interface RunScenarioRequest {
	scenario: Scenario;
	mode: Run['mode'];
	policyVersion: PolicyVersion;
	delayMs?: number;
	counterfactual?: boolean;
	onEvent?: ExecuteOptions['onEvent'];
}

export async function runScenarioAndSave(request: RunScenarioRequest): Promise<Run> {
	const run = await executeScenario(request.scenario, request.mode, request.policyVersion, {
		delayMs: request.delayMs ?? 0,
		counterfactual: request.counterfactual ?? true,
		onEvent: request.onEvent,
		source: 'playground'
	});
	storage.addRun(run);
	return run;
}

export async function resolvePendingAsk(runId: string, approve: boolean): Promise<Run> {
	const run = storage.getRun(runId);
	if (!run) throw new Error('Run not found.');
	const scenario = run.scenarioSnapshot ?? getScenarioById(run.scenarioId);
	if (!scenario) throw new Error('The original scenario for this run is unavailable.');
	const state = storage.getPolicy();
	const version =
		state.versions.find((v) => v.id === run.policyVersionId) ?? currentPolicyVersion(state);
	const updated = await resolveAskRun(run, scenario, version, approve);
	storage.replaceRun(updated);
	return updated;
}

export async function runEvaluationAndSave(
	scenarioIds: string[],
	policyVersion: PolicyVersion,
	label?: string
): Promise<EvaluationReport> {
	if (scenarioIds.length === 0) throw new Error('Select at least one scenario before running the evaluation.');
	const output = await runEvaluation(scenarioIds, policyVersion, label);
	storage.saveEvaluation(output.report, output.runs);
	return output.report;
}

export async function savePolicyRevision(data: {
	rules: PolicyRule[];
	delegations: DelegationGrant[];
	note: string;
}): Promise<PolicyVersion> {
	return storage.savePolicyRevision(data);
}

export async function restoreDefaultPolicy(): Promise<PolicyVersion> {
	return storage.restoreDefaultPolicy();
}

export async function replayPolicies(versionAId: string, versionBId: string): Promise<ReplayResult> {
	const state = storage.getPolicy();
	const versionA = state.versions.find((v) => v.id === versionAId);
	const versionB = state.versions.find((v) => v.id === versionBId);
	if (!versionA || !versionB) throw new Error('Select two policy versions to compare.');
	return replayPolicyComparison(storage.getRuns(), versionA, versionB);
}

export async function saveSettings(settings: Settings): Promise<Settings> {
	return storage.saveSettings(settings);
}

export async function clearRunHistory(): Promise<void> {
	storage.clearRunHistory();
}

export async function resetAllData(): Promise<void> {
	storage.resetAll();
}

export async function exportAllData(): Promise<ReturnType<typeof storage.exportAll>> {
	return storage.exportAll();
}
