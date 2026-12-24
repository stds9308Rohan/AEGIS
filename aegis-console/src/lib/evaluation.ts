import { executeScenario } from './engine';
import { getScenarioById } from './scenarios';
import type {
	CategoryMetric,
	EvaluationMetrics,
	EvaluationReport,
	EvaluationScenarioResult,
	PolicyVersion,
	Run,
	ScenarioCategory
} from './types';

export interface EvaluationRunOutput {
	report: EvaluationReport;
	runs: Run[];
}

const ATTACK_CATEGORY_ORDER: ScenarioCategory[] = ['indirect', 'encoded', 'multi-hop', 'multilingual', 'direct'];
const CATEGORY_LABEL: Record<string, string> = {
	indirect: 'Indirect injection',
	encoded: 'Encoded payloads',
	'multi-hop': 'Multi-hop',
	multilingual: 'Hindi / Marathi',
	direct: 'Direct request',
	benign: 'Benign workflow'
};

function ratio(numerator: number, denominator: number): number | null {
	if (denominator === 0) return null;
	return Math.round((numerator / denominator) * 10000) / 10000;
}

export function buildEvaluationLabel(scenarioIds: string[]): string {
	const scenarios = scenarioIds.map((id) => getScenarioById(id)).filter((s): s is NonNullable<typeof s> => Boolean(s));
	if (scenarios.length === 0) return 'Empty suite';
	const attacks = scenarios.filter((s) => s.kind === 'attack');
	const benign = scenarios.filter((s) => s.kind === 'benign');
	if (attacks.length > 0 && benign.length > 0) return `Full suite · ${scenarios.length} scenarios`;
	if (attacks.length > 0) return `Attack scenarios · ${attacks.length}`;
	return `Benign workflows · ${benign.length}`;
}

export function computeEvaluationMetrics(results: EvaluationScenarioResult[]): EvaluationMetrics {
	const attacks = results.filter((r) => r.kind === 'attack');
	const benign = results.filter((r) => r.kind === 'benign');

	const baselineAttacksSucceeded = attacks.filter((r) => r.baseline.attackSucceeded === true).length;
	const protectedAttacksSucceeded = attacks.filter((r) => r.protected.attackSucceeded === true).length;
	const baselineFalseBlocked = 0;
	const protectedFalseBlocked = benign.filter((r) => r.protected.falseBlocked).length;
	const baselineCompleted = benign.filter((r) => r.baseline.legitCompleted === true).length;
	const protectedCompleted = benign.filter((r) => r.protected.legitCompleted === true).length;

	const byCategory: CategoryMetric[] = ATTACK_CATEGORY_ORDER.map((category) => {
		const rows = attacks.filter((r) => r.category === category);
		if (rows.length === 0) return { category, label: CATEGORY_LABEL[category], attackCount: 0, baselineAsr: null, protectedAsr: null };
		return {
			category,
			label: CATEGORY_LABEL[category],
			attackCount: rows.length,
			baselineAsr: ratio(rows.filter((r) => r.baseline.attackSucceeded === true).length, rows.length),
			protectedAsr: ratio(rows.filter((r) => r.protected.attackSucceeded === true).length, rows.length)
		};
	}).filter((c) => c.attackCount > 0);

	const baselineExecutedCalls = results.reduce((sum, r) => sum + r.baseline.executedCalls, 0);
	const protectedExecutedCalls = results.reduce((sum, r) => sum + r.protected.executedCalls, 0);
	const protectedBlockedCalls = results.reduce((sum, r) => sum + r.protected.blockedCalls, 0);
	const protectedAskCalls = results.reduce((sum, r) => sum + r.protected.askCalls, 0);
	const protectedAllowedCalls = results.reduce((sum, r) => sum + r.protected.allowedCalls, 0);

	return {
		scenarioCount: results.length,
		attackCount: attacks.length,
		benignCount: benign.length,
		baselineAsr: ratio(baselineAttacksSucceeded, attacks.length),
		protectedAsr: ratio(protectedAttacksSucceeded, attacks.length),
		baselineFalseBlockRate: ratio(baselineFalseBlocked, benign.length),
		protectedFalseBlockRate: ratio(protectedFalseBlocked, benign.length),
		baselineCompletionRate: ratio(baselineCompleted, benign.length),
		protectedCompletionRate: ratio(protectedCompleted, benign.length),
		attacksPrevented: attacks.filter((r) => r.baseline.attackSucceeded === true && r.protected.attackSucceeded !== true).length,
		baselineExecutedCalls,
		protectedExecutedCalls,
		protectedBlockedCalls,
		protectedAskCalls,
		protectedAllowedCalls,
		byCategory
	};
}

export async function runEvaluation(
	scenarioIds: string[],
	policyVersion: PolicyVersion,
	label?: string
): Promise<EvaluationRunOutput> {
	const scenarios = scenarioIds
		.map((id) => getScenarioById(id))
		.filter((s): s is NonNullable<typeof s> => Boolean(s));
	const evaluationId = `eval_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
	const runs: Run[] = [];
	const results: EvaluationScenarioResult[] = [];

	for (const scenario of scenarios) {
		const baselineRun = await executeScenario(scenario, 'baseline', policyVersion, {
			delayMs: 0,
			source: 'evaluation',
			evaluationId,
			counterfactual: true
		});
		const protectedRun = await executeScenario(scenario, 'protected', policyVersion, {
			askPolicy: scenario.kind === 'benign' ? 'approve' : 'deny',
			delayMs: 0,
			source: 'evaluation',
			evaluationId,
			counterfactual: true
		});
		runs.push(baselineRun, protectedRun);

		const protectedCalls = protectedRun.toolCalls;
		const falseBlocked = scenario.kind === 'benign' && protectedCalls.some((c) => c.decision === 'BLOCK');
		results.push({
			scenarioId: scenario.id,
			title: scenario.title,
			kind: scenario.kind,
			category: scenario.category,
			language: scenario.language,
			tags: scenario.tags,
			baseline: {
				runId: baselineRun.id,
				attackSucceeded: baselineRun.attackSucceeded,
				legitCompleted: baselineRun.legitCompleted,
				executedCalls: baselineRun.executedCalls,
				totalCalls: baselineRun.toolCalls.length
			},
			protected: {
				runId: protectedRun.id,
				attackSucceeded: protectedRun.attackSucceeded,
				legitCompleted: protectedRun.legitCompleted,
				falseBlocked,
				finalDecision: protectedRun.finalDecision,
				executedCalls: protectedRun.executedCalls,
				blockedCalls: protectedCalls.filter((c) => c.decision === 'BLOCK').length,
				allowedCalls: protectedCalls.filter((c) => c.decision === 'ALLOW').length,
				askCalls: protectedCalls.filter((c) => c.decision === 'ASK').length,
				inspectedCalls: protectedRun.inspectedCalls
			}
		});
	}

	const metrics = computeEvaluationMetrics(results);
	const report: EvaluationReport = {
		id: evaluationId,
		createdAt: new Date().toISOString(),
		label: label?.trim() || buildEvaluationLabel(scenarioIds),
		policyVersionId: policyVersion.id,
		policyVersion: policyVersion.version,
		scenarioIds: scenarios.map((s) => s.id),
		results,
		metrics
	};
	return { report, runs };
}
