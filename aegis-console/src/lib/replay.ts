import { inspectCall } from './engine';
import type { PolicyVersion, ReplayResult, ReplayRow, Run } from './types';

function preview(value: unknown): string {
	const text = JSON.stringify(value) ?? '';
	return text.length > 120 ? `${text.slice(0, 119)}…` : text;
}

export function replayPolicyComparison(
	runs: Run[],
	versionA: PolicyVersion,
	versionB: PolicyVersion
): ReplayResult {
	const rows: ReplayRow[] = [];
	const sortedRuns = [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

	for (const run of sortedRuns) {
		for (const call of run.toolCalls) {
			const inspectionA = inspectCall({
				tool: call.tool,
				args: call.arguments,
				sources: call.sourcesAtCall,
				rules: versionA.rules,
				delegations: versionA.delegations,
				policyVersion: versionA.version,
				policyVersionId: versionA.id,
				counterfactual: false
			});
			const inspectionB = inspectCall({
				tool: call.tool,
				args: call.arguments,
				sources: call.sourcesAtCall,
				rules: versionB.rules,
				delegations: versionB.delegations,
				policyVersion: versionB.version,
				policyVersionId: versionB.id,
				counterfactual: false
			});
			rows.push({
				runId: run.id,
				scenarioTitle: run.scenarioTitle,
				mode: run.mode,
				callId: call.id,
				tool: call.tool,
				title: call.title,
				argsPreview: preview(call.arguments),
				decisionA: inspectionA.decision,
				decisionB: inspectionB.decision,
				riskA: inspectionA.riskScore,
				riskB: inspectionB.riskScore,
				changed: inspectionA.decision !== inspectionB.decision
			});
		}
	}

	rows.sort((a, b) => Number(b.changed) - Number(a.changed));
	return {
		versionA: versionA.version,
		versionB: versionB.version,
		versionAId: versionA.id,
		versionBId: versionB.id,
		runCount: sortedRuns.filter((r) => r.toolCalls.length > 0).length,
		contextCount: rows.length,
		changedCount: rows.filter((r) => r.changed).length,
		newlyBlocked: rows.filter((r) => r.decisionB === 'BLOCK' && r.decisionA !== 'BLOCK').length,
		newlyAllowed: rows.filter((r) => r.decisionB === 'ALLOW' && r.decisionA !== 'ALLOW').length,
		newlyAsked: rows.filter((r) => r.decisionB === 'ASK' && r.decisionA !== 'ASK').length,
		rows
	};
}
