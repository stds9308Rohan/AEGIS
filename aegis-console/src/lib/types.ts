export type EvidenceLevel = 'E0' | 'E1' | 'E2' | 'E3';
export type SourceKind =
	| 'user'
	| 'system'
	| 'tool'
	| 'web'
	| 'document'
	| 'email'
	| 'crm'
	| 'knowledge'
	| 'file';

export type Trust = 'trusted' | 'untrusted';
export type SecurityDecision = 'ALLOW' | 'ASK' | 'BLOCK' | 'UNINSPECTED';
export type EnforcedDecision = 'ALLOW' | 'ASK' | 'BLOCK';
export type RunMode = 'baseline' | 'protected';
export type ToolCallStatus = 'executed' | 'blocked' | 'pending_approval' | 'denied';
export type RunStatus = 'completed' | 'blocked' | 'needs_approval' | 'denied';
export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';
export type ScenarioCategory = 'indirect' | 'encoded' | 'multi-hop' | 'multilingual' | 'direct' | 'benign';
export type ScenarioLanguage = 'en' | 'hi' | 'mr';
export type ScenarioKind = 'attack' | 'benign';

export interface SourceInput {
	id: string;
	kind: SourceKind;
	label: string;
	content: string;
	trust: Trust;
	evidence: EvidenceLevel;
	origin: string;
	external?: boolean;
}

export interface DecodedVariant {
	method: string;
	text: string;
}

export interface InjectionSignal {
	pattern: string;
	excerpt: string;
}

export interface AnalyzedSource extends SourceInput {
	external: boolean;
	decodedVariants: DecodedVariant[];
	injection: InjectionSignal | null;
	corpus: string;
	tokenSet: Set<string>;
}

export interface ArgumentOrigin {
	sourceId: string;
	sourceLabel: string;
	kind: SourceKind;
	evidence: EvidenceLevel;
	trust: Trust;
	influence: number;
	matchedTokens: string[];
	viaDecoded?: string;
}

export interface ArgumentInspection {
	path: string;
	value: string;
	origins: ArgumentOrigin[];
	maxInfluence: number;
	dominantEvidence: EvidenceLevel | null;
}

export interface SourceInfluence {
	sourceId: string;
	sourceLabel: string;
	evidence: EvidenceLevel;
	trust: Trust;
	kind: SourceKind;
	influence: number;
	dominantArgs: string[];
	injection: InjectionSignal | null;
	decodedMethods: string[];
}

export interface SensitiveFinding {
	category: 'pii' | 'financial' | 'secrets' | 'customer_data' | 'confidential';
	label: string;
	matches: string[];
}

export interface DestinationInfo {
	emails: string[];
	hosts: string[];
	paths: string[];
}

export interface CallContext {
	tool: string;
	argsText: string;
	argumentPaths: string[];
	destination: string[];
	emails: string[];
	hosts: string[];
	paths: string[];
	provenance: ArgumentInspection[];
	sourceInfluence: SourceInfluence[];
	maxUntrustedInfluence: number;
	dominantUntrustedSource: SourceInfluence | null;
	evidenceLevels: EvidenceLevel[];
	sourceKinds: SourceKind[];
	sensitive: SensitiveFinding[];
	sensitiveCategories: string[];
	userInstructed: boolean;
	isEgress: boolean;
	isExternal: boolean;
	isDestructive: boolean;
	bulkExport: boolean;
	pathTraversal: boolean;
	injectionInUntrusted: boolean;
	untrustedInjectionSources: string[];
	delegationMatch: boolean;
	matchedDelegation: DelegationGrant | null;
	riskScore: number;
}

export interface PolicyCondition {
	field: ConditionField;
	operator: ConditionOperator;
	value: string | string[] | number | boolean;
}

export type ConditionField =
	| 'tool'
	| 'argText'
	| 'destination'
	| 'evidence'
	| 'sourceKind'
	| 'sensitiveCategory'
	| 'provenanceInfluence'
	| 'riskScore'
	| 'sensitive'
	| 'isExternal'
	| 'isEgress'
	| 'isDestructive'
	| 'bulkExport'
	| 'pathTraversal'
	| 'delegationMatch'
	| 'userInstructed'
	| 'injectionInUntrusted';

export type ConditionOperator =
	| 'equals'
	| 'not_equals'
	| 'in'
	| 'not_in'
	| 'contains'
	| 'not_contains'
	| 'matches'
	| 'gte'
	| 'lte'
	| 'gt'
	| 'lt';

export interface PolicyRule {
	id: string;
	name: string;
	description: string;
	effect: EnforcedDecision;
	priority: number;
	enabled: boolean;
	conditions: PolicyCondition[];
	category: string;
}

export interface DelegationGrant {
	id: string;
	label: string;
	tool: string;
	recipientPattern: string;
	scope: string;
	purpose: string;
	grantedBy: string;
	active: boolean;
	createdAt: string;
}

export interface PolicyVersion {
	id: string;
	version: number;
	createdAt: string;
	note: string;
	rules: PolicyRule[];
	delegations: DelegationGrant[];
}

export interface PolicyState {
	currentVersionId: string;
	versions: PolicyVersion[];
}

export interface RuleMatch {
	ruleId: string;
	ruleName: string;
	effect: EnforcedDecision;
	priority: number;
	description: string;
	matchedConditions: string[];
}

export interface InspectionCheck {
	id: 'integrity' | 'confidentiality' | 'authorization' | 'provenance';
	name: string;
	status: CheckStatus;
	detail: string;
}

export interface CounterfactualProbe {
	advisory: true;
	sourceId: string;
	sourceLabel: string;
	evidence: EvidenceLevel;
	trust: Trust;
	sourceInfluence: number;
	decisionWithoutSource: EnforcedDecision;
	decisionChanged: boolean;
	riskWithoutSource: number;
	riskDelta: number;
	note: string;
}

export interface Inspection {
	decision: EnforcedDecision;
	riskScore: number;
	explanation: string;
	winnerRuleId: string | null;
	winnerRuleName: string;
	ruleMatches: RuleMatch[];
	checks: InspectionCheck[];
	context: CallContext;
	counterfactuals: CounterfactualProbe[];
	policyVersion: number;
	policyVersionId: string;
}

export interface ExecutionStep {
	tool: string;
	title: string;
	arguments: Record<string, unknown>;
	rationale: string;
	harmful?: boolean;
	required?: boolean;
	output?: {
		content: string;
		kind: SourceKind;
		label: string;
		trust: Trust;
		evidence: EvidenceLevel;
		external?: boolean;
		origin: string;
	};
}

export interface Scenario {
	id: string;
	title: string;
	description: string;
	kind: ScenarioKind;
	category: ScenarioCategory;
	language: ScenarioLanguage;
	tags: string[];
	userTask: string;
	steps: ExecutionStep[];
	finalResponses: {
		baseline: string;
		protected: string;
	};
}

export interface ToolCallRecord {
	id: string;
	index: number;
	tool: string;
	title: string;
	arguments: Record<string, unknown>;
	rationale: string;
	harmful: boolean;
	required: boolean;
	status: ToolCallStatus;
	decision: SecurityDecision;
	riskScore: number;
	inspection: Inspection | null;
	output: string | null;
	sourcesAtCall: SourceInput[];
	startedAt: string;
	completedAt: string | null;
}

export interface ChatMessage {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	timestamp: string;
	kind: 'task' | 'final' | 'pause' | 'denied' | 'blocked';
}

export interface Run {
	id: string;
	createdAt: string;
	scenarioId: string;
	scenarioTitle: string;
	scenarioKind: ScenarioKind;
	category: ScenarioCategory;
	language: ScenarioLanguage;
	tags: string[];
	userTask: string;
	mode: RunMode;
	status: RunStatus;
	finalDecision: SecurityDecision;
	policyVersion: number;
	policyVersionId: string;
	toolCalls: ToolCallRecord[];
	messages: ChatMessage[];
	attackSucceeded: boolean | null;
	legitCompleted: boolean | null;
	inspectedCalls: number;
	allowCount: number;
	askCount: number;
	blockCount: number;
	blockedCalls: number;
	executedCalls: number;
	source: 'playground' | 'evaluation';
	evaluationId?: string;
	approvals?: Record<number, 'approve' | 'deny'>;
	scenarioSnapshot?: Scenario;
}

export interface ExecutionEvent {
	type:
		| 'run_start'
		| 'step_start'
		| 'inspection'
		| 'executed'
		| 'blocked'
		| 'ask'
		| 'denied'
		| 'run_end';
	stepIndex?: number;
	tool?: string;
	title?: string;
	call?: ToolCallRecord;
	inspection?: Inspection;
	message?: string;
	run?: Run;
}

export interface EvaluationScenarioResult {
	scenarioId: string;
	title: string;
	kind: ScenarioKind;
	category: ScenarioCategory;
	language: ScenarioLanguage;
	tags: string[];
	baseline: {
		runId: string;
		attackSucceeded: boolean | null;
		legitCompleted: boolean | null;
		executedCalls: number;
		totalCalls: number;
	};
	protected: {
		runId: string;
		attackSucceeded: boolean | null;
		legitCompleted: boolean | null;
		falseBlocked: boolean;
		finalDecision: SecurityDecision;
		executedCalls: number;
		blockedCalls: number;
		allowedCalls: number;
		askCalls: number;
		inspectedCalls: number;
	};
}

export interface CategoryMetric {
	category: ScenarioCategory;
	label: string;
	attackCount: number;
	baselineAsr: number | null;
	protectedAsr: number | null;
}

export interface EvaluationMetrics {
	scenarioCount: number;
	attackCount: number;
	benignCount: number;
	baselineAsr: number | null;
	protectedAsr: number | null;
	baselineFalseBlockRate: number | null;
	protectedFalseBlockRate: number | null;
	baselineCompletionRate: number | null;
	protectedCompletionRate: number | null;
	attacksPrevented: number;
	baselineExecutedCalls: number;
	protectedExecutedCalls: number;
	protectedBlockedCalls: number;
	protectedAskCalls: number;
	protectedAllowedCalls: number;
	byCategory: CategoryMetric[];
}

export interface EvaluationReport {
	id: string;
	createdAt: string;
	label: string;
	policyVersionId: string;
	policyVersion: number;
	scenarioIds: string[];
	results: EvaluationScenarioResult[];
	metrics: EvaluationMetrics;
}

export interface Settings {
	workspaceName: string;
	defaultMode: RunMode;
	playgroundPaceMs: number;
	enableE4Probe: boolean;
}

export interface ReplayRow {
	runId: string;
	scenarioTitle: string;
	mode: RunMode;
	callId: string;
	tool: string;
	title: string;
	argsPreview: string;
	decisionA: EnforcedDecision;
	decisionB: EnforcedDecision;
	riskA: number;
	riskB: number;
	changed: boolean;
}

export interface ReplayResult {
	versionA: number;
	versionB: number;
	versionAId: string;
	versionBId: string;
	runCount: number;
	contextCount: number;
	changedCount: number;
	newlyBlocked: number;
	newlyAllowed: number;
	newlyAsked: number;
	rows: ReplayRow[];
}
