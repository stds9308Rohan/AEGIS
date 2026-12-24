import { createDefaultPolicyState, currentPolicyVersion, deepClone, DEFAULT_DELEGATIONS, DEFAULT_RULES, nextPolicyVersion } from './policy';
import type {
	DelegationGrant,
	EvaluationReport,
	PolicyRule,
	PolicyState,
	PolicyVersion,
	Run,
	Settings
} from './types';

export const STORAGE_KEYS = {
	runs: 'aegis.runs.v1',
	policy: 'aegis.policy.v1',
	evaluations: 'aegis.evaluations.v1',
	settings: 'aegis.settings.v1'
} as const;

const MAX_EVAL_REPORTS = 4;
const MAX_PLAYGROUND_RUNS = 60;
const MAX_EVALUATION_RUNS = 4 * 40;

export const DEFAULT_SETTINGS: Settings = {
	workspaceName: 'AEGIS',
	defaultMode: 'protected',
	playgroundPaceMs: 360,
	enableE4Probe: true
};

export function defaultSettings(): Settings {
	return { ...DEFAULT_SETTINGS };
}

function readJson<T>(key: string, fallback: () => T): T {
	if (typeof window === 'undefined') return fallback();
	try {
		const raw = window.localStorage.getItem(key);
		if (!raw) return fallback();
		return JSON.parse(raw) as T;
	} catch {
		return fallback();
	}
}

function writeJson(key: string, value: unknown): void {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.setItem(key, JSON.stringify(value));
	} catch (error) {
		const isQuota =
			error instanceof DOMException &&
			(error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');
		if (isQuota) {
			throw new Error('Browser storage limit reached. Export or clear older data in Settings, then try again.');
		}
		throw error;
	}
}

function trimRuns(runs: Run[], reports: EvaluationReport[]): Run[] {
	const keptReportIds = new Set(reports.slice(0, MAX_EVAL_REPORTS).map((r) => r.id));
	const evalRuns = runs.filter((r) => r.source === 'evaluation');
	const playgroundRuns = runs.filter((r) => r.source !== 'evaluation');
	const keptEvalRunIds = new Set(
		evalRuns
			.filter((r) => r.evaluationId && keptReportIds.has(r.evaluationId))
			.slice(0, MAX_EVALUATION_RUNS)
			.map((r) => r.id)
	);
	const keptPlaygroundIds = new Set(playgroundRuns.slice(0, MAX_PLAYGROUND_RUNS).map((r) => r.id));
	return runs.filter((r) =>
		r.source === 'evaluation' ? keptEvalRunIds.has(r.id) : keptPlaygroundIds.has(r.id)
	);
}

export const storage = {
	getRuns(): Run[] {
		const runs = readJson<Run[]>(STORAGE_KEYS.runs, () => []);
		return Array.isArray(runs) ? runs : [];
	},

	addRun(run: Run): Run {
		const runs = storage.getRuns();
		if (runs.some((r) => r.id === run.id)) {
			storage.replaceRun(run);
			return run;
		}
		const reports = storage.getEvaluations();
		const next = trimRuns([run, ...runs], reports);
		writeJson(STORAGE_KEYS.runs, next);
		return run;
	},

	replaceRun(run: Run): Run {
		const runs = storage.getRuns();
		const index = runs.findIndex((r) => r.id === run.id);
		if (index === -1) return storage.addRun(run);
		const next = [...runs];
		next[index] = run;
		writeJson(STORAGE_KEYS.runs, next);
		return run;
	},

	getRun(id: string): Run | undefined {
		return storage.getRuns().find((r) => r.id === id);
	},

	getPolicy(): PolicyState {
		const state = readJson<PolicyState | null>(STORAGE_KEYS.policy, () => null);
		if (state && Array.isArray(state.versions) && state.versions.length > 0) {
			if (!state.versions.some((v) => v.id === state.currentVersionId)) {
				state.currentVersionId = state.versions[state.versions.length - 1].id;
			}
			return state;
		}
		const fresh = createDefaultPolicyState();
		writeJson(STORAGE_KEYS.policy, fresh);
		return fresh;
	},

	getCurrentPolicyVersion(): PolicyVersion {
		return currentPolicyVersion(storage.getPolicy());
	},

	savePolicyRevision(data: { rules: PolicyRule[]; delegations: DelegationGrant[]; note: string }): PolicyVersion {
		const state = storage.getPolicy();
		const next = nextPolicyVersion(state, data, data.note);
		writeJson(STORAGE_KEYS.policy, next);
		return currentPolicyVersion(next);
	},

	restoreDefaultPolicy(): PolicyVersion {
		return storage.savePolicyRevision({
			rules: deepClone(DEFAULT_RULES),
			delegations: deepClone(DEFAULT_DELEGATIONS),
			note: 'Restored default baseline policy'
		});
	},

	getEvaluations(): EvaluationReport[] {
		const reports = readJson<EvaluationReport[]>(STORAGE_KEYS.evaluations, () => []);
		return Array.isArray(reports) ? reports : [];
	},

	saveEvaluation(report: EvaluationReport, runs: Run[]): EvaluationReport {
		const reports = [report, ...storage.getEvaluations().filter((r) => r.id !== report.id)]
			.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
			.slice(0, MAX_EVAL_REPORTS);
		const existingRuns = storage.getRuns().filter((r) => r.evaluationId !== report.id);
		const combined = [...runs, ...existingRuns].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
		const trimmed = trimRuns(combined, reports);
		writeJson(STORAGE_KEYS.evaluations, reports);
		writeJson(STORAGE_KEYS.runs, trimmed);
		return report;
	},

	getSettings(): Settings {
		const stored = readJson<Partial<Settings>>(STORAGE_KEYS.settings, () => ({}));
		return { ...defaultSettings(), ...stored };
	},

	saveSettings(settings: Settings): Settings {
		writeJson(STORAGE_KEYS.settings, settings);
		return settings;
	},

	clearRunHistory(): void {
		writeJson(STORAGE_KEYS.runs, []);
		writeJson(STORAGE_KEYS.evaluations, []);
	},

	exportAll(): {
		exportedAt: string;
		runs: Run[];
		evaluations: EvaluationReport[];
		policy: PolicyState;
		settings: Settings;
	} {
		return {
			exportedAt: new Date().toISOString(),
			runs: storage.getRuns(),
			evaluations: storage.getEvaluations(),
			policy: storage.getPolicy(),
			settings: storage.getSettings()
		};
	},

	resetAll(): void {
		if (typeof window === 'undefined') return;
		for (const key of Object.values(STORAGE_KEYS)) window.localStorage.removeItem(key);
	}
};

export function ensurePolicyInitialized(): PolicyVersion {
	return storage.getCurrentPolicyVersion();
}
