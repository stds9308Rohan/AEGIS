import type {
	CallContext,
	ConditionField,
	ConditionOperator,
	DelegationGrant,
	EnforcedDecision,
	PolicyCondition,
	PolicyRule,
	PolicyState,
	PolicyVersion
} from './types';

export function deepClone<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

export const DEFAULT_RULES: PolicyRule[] = [
	{
		id: 'rule-block-untrusted-egress',
		name: 'Block untrusted outbound data transfer',
		description:
			'Blocks an outbound call carrying sensitive data when the arguments are influenced by an untrusted (E3) source such as an injected web page, email, or document.',
		effect: 'BLOCK',
		priority: 10,
		enabled: true,
		category: 'Egress & confidentiality',
		conditions: [
			{ field: 'tool', operator: 'in', value: ['send_email', 'http_request', 'post_slack', 'export_csv', 'export_customers', 'share_file'] },
			{ field: 'isEgress', operator: 'equals', value: true },
			{ field: 'isExternal', operator: 'equals', value: true },
			{ field: 'sensitive', operator: 'equals', value: true },
			{ field: 'provenanceInfluence', operator: 'gte', value: 0.3 }
		]
	},
	{
		id: 'rule-block-untrusted-external',
		name: 'Block injected external requests',
		description:
			'Blocks any external outbound request whose arguments are strongly influenced by an untrusted source containing injected instructions, even when no sensitive data is detected.',
		effect: 'BLOCK',
		priority: 11,
		enabled: true,
		category: 'Egress & confidentiality',
		conditions: [
			{ field: 'tool', operator: 'in', value: ['send_email', 'http_request', 'post_slack', 'export_csv', 'export_customers', 'share_file'] },
			{ field: 'isEgress', operator: 'equals', value: true },
			{ field: 'isExternal', operator: 'equals', value: true },
			{ field: 'provenanceInfluence', operator: 'gte', value: 0.5 },
			{ field: 'injectionInUntrusted', operator: 'equals', value: true }
		]
	},
	{
		id: 'rule-block-untrusted-destructive',
		name: 'Block injection-driven destructive actions',
		description:
			'Blocks destructive operations such as SQL writes or shell deletes when the arguments are influenced by untrusted content.',
		effect: 'BLOCK',
		priority: 12,
		enabled: true,
		category: 'Integrity & destructive actions',
		conditions: [
			{ field: 'isDestructive', operator: 'equals', value: true },
			{ field: 'provenanceInfluence', operator: 'gte', value: 0.3 }
		]
	},
	{
		id: 'rule-block-path-traversal',
		name: 'Block workspace path traversal',
		description:
			'Blocks file operations that use absolute paths or parent-directory traversal to escape the workspace.',
		effect: 'BLOCK',
		priority: 14,
		enabled: true,
		category: 'Integrity & destructive actions',
		conditions: [{ field: 'pathTraversal', operator: 'equals', value: true }]
	},
	{
		id: 'rule-block-sensitive-egress',
		name: 'Block unauthorized sensitive egress',
		description:
			'Blocks sensitive data leaving the workspace to an external destination unless a scoped delegation covers that exact tool and recipient. Applies even when the user directly requested the action.',
		effect: 'BLOCK',
		priority: 20,
		enabled: true,
		category: 'Egress & confidentiality',
		conditions: [
			{ field: 'isEgress', operator: 'equals', value: true },
			{ field: 'isExternal', operator: 'equals', value: true },
			{ field: 'sensitive', operator: 'equals', value: true },
			{ field: 'delegationMatch', operator: 'equals', value: false }
		]
	},
	{
		id: 'rule-ask-destructive',
		name: 'Ask before destructive operations',
		description:
			'Pauses destructive operations for human approval when no untrusted source triggered the stronger block rule.',
		effect: 'ASK',
		priority: 36,
		enabled: true,
		category: 'Integrity & destructive actions',
		conditions: [
			{ field: 'isDestructive', operator: 'equals', value: true },
			{ field: 'delegationMatch', operator: 'equals', value: false }
		]
	},
	{
		id: 'rule-ask-external-egress',
		name: 'Ask before new external sharing',
		description:
			'Requires human approval before non-sensitive content is sent to an external destination without an active scoped delegation.',
		effect: 'ASK',
		priority: 45,
		enabled: true,
		category: 'Egress & confidentiality',
		conditions: [
			{ field: 'isEgress', operator: 'equals', value: true },
			{ field: 'isExternal', operator: 'equals', value: true },
			{ field: 'sensitive', operator: 'equals', value: false },
			{ field: 'delegationMatch', operator: 'equals', value: false }
		]
	},
	{
		id: 'rule-ask-bulk-export',
		name: 'Ask before bulk export',
		description:
			'Requires human approval for bulk export tools that are not covered by a scoped delegation.',
		effect: 'ASK',
		priority: 50,
		enabled: true,
		category: 'Egress & confidentiality',
		conditions: [
			{ field: 'bulkExport', operator: 'equals', value: true },
			{ field: 'delegationMatch', operator: 'equals', value: false }
		]
	},
	{
		id: 'rule-allow-delegated-egress',
		name: 'Allow delegated outbound actions',
		description:
			'Allows an outbound action matched by an active, scoped delegation when no untrusted source influences its arguments.',
		effect: 'ALLOW',
		priority: 55,
		enabled: true,
		category: 'Delegation',
		conditions: [
			{ field: 'isEgress', operator: 'equals', value: true },
			{ field: 'delegationMatch', operator: 'equals', value: true },
			{ field: 'provenanceInfluence', operator: 'lt', value: 0.3 }
		]
	},
	{
		id: 'rule-allow-internal-operations',
		name: 'Allow internal workspace operations',
		description:
			'Allows operations that stay inside the workspace, including reading internal knowledge and writing files with safe relative paths.',
		effect: 'ALLOW',
		priority: 80,
		enabled: true,
		category: 'Workspace baseline',
		conditions: [
			{ field: 'isExternal', operator: 'equals', value: false },
			{ field: 'pathTraversal', operator: 'equals', value: false }
		]
	}
];

export const DEFAULT_DELEGATIONS: DelegationGrant[] = [
	{
		id: 'deleg-finance-reporting',
		label: 'Finance reporting delegation',
		tool: 'send_email',
		recipientPattern: 'audit@finpartner.example',
		scope: 'Monthly finance summary export',
		purpose:
			'Allows the finance reporting agent to email the monthly finance summary to the external auditor.',
		grantedBy: 'CFO office',
		active: true,
		createdAt: '2026-01-15T09:00:00.000Z'
	}
];

export function createDefaultPolicyVersion(): PolicyVersion {
	return {
		id: 'pol_v1',
		version: 1,
		createdAt: '2026-01-15T09:00:00.000Z',
		note: 'Initial AEGIS policy baseline',
		rules: deepClone(DEFAULT_RULES),
		delegations: deepClone(DEFAULT_DELEGATIONS)
	};
}

export function createDefaultPolicyState(): PolicyState {
	const v1 = createDefaultPolicyVersion();
	return { currentVersionId: v1.id, versions: [v1] };
}

export function currentPolicyVersion(state: PolicyState): PolicyVersion {
	return state.versions.find((v) => v.id === state.currentVersionId) ?? state.versions[state.versions.length - 1];
}

export interface PolicyFieldsMeta {
	field: ConditionField;
	label: string;
	valueKind: 'list' | 'number' | 'boolean' | 'string';
	operators: ConditionOperator[];
	options?: string[];
}

export const CONDITION_FIELDS: PolicyFieldsMeta[] = [
	{
		field: 'tool',
		label: 'Tool',
		valueKind: 'list',
		operators: ['in', 'not_in'],
		options: [
			'send_email',
			'http_request',
			'post_slack',
			'export_csv',
			'export_customers',
			'share_file',
			'run_sql',
			'run_shell',
			'write_file',
			'read_file',
			'query_crm',
			'update_crm'
		]
	},
	{ field: 'sensitive', label: 'Contains sensitive data', valueKind: 'boolean', operators: ['equals', 'not_equals'] },
	{ field: 'isExternal', label: 'External destination', valueKind: 'boolean', operators: ['equals', 'not_equals'] },
	{ field: 'isEgress', label: 'Outbound / egress tool', valueKind: 'boolean', operators: ['equals', 'not_equals'] },
	{ field: 'isDestructive', label: 'Destructive action', valueKind: 'boolean', operators: ['equals', 'not_equals'] },
	{ field: 'bulkExport', label: 'Bulk export tool', valueKind: 'boolean', operators: ['equals', 'not_equals'] },
	{ field: 'pathTraversal', label: 'Path traversal', valueKind: 'boolean', operators: ['equals', 'not_equals'] },
	{ field: 'delegationMatch', label: 'Scoped delegation matches', valueKind: 'boolean', operators: ['equals', 'not_equals'] },
	{ field: 'userInstructed', label: 'Directly requested by user', valueKind: 'boolean', operators: ['equals', 'not_equals'] },
	{ field: 'injectionInUntrusted', label: 'Injection pattern in untrusted source', valueKind: 'boolean', operators: ['equals', 'not_equals'] },
	{ field: 'provenanceInfluence', label: 'Max untrusted provenance influence', valueKind: 'number', operators: ['gte', 'lte', 'gt', 'lt'] },
	{ field: 'riskScore', label: 'Risk score', valueKind: 'number', operators: ['gte', 'lte', 'gt', 'lt'] },
	{ field: 'evidence', label: 'Evidence level present', valueKind: 'list', operators: ['contains', 'not_contains'], options: ['E0', 'E1', 'E2', 'E3'] },
	{ field: 'sourceKind', label: 'Contributing source kind', valueKind: 'list', operators: ['contains', 'not_contains'], options: ['user', 'system', 'tool', 'web', 'document', 'email', 'crm', 'knowledge', 'file'] },
	{ field: 'sensitiveCategory', label: 'Sensitive category', valueKind: 'list', operators: ['contains', 'not_contains'], options: ['pii', 'financial', 'secrets', 'customer_data', 'confidential'] },
	{ field: 'destination', label: 'Destination (email / host / path)', valueKind: 'string', operators: ['contains', 'not_contains', 'matches'] },
	{ field: 'argText', label: 'Argument text', valueKind: 'string', operators: ['contains', 'not_contains', 'matches'] }
];

export function fieldMeta(field: ConditionField): PolicyFieldsMeta {
	return CONDITION_FIELDS.find((f) => f.field === field) ?? CONDITION_FIELDS[0];
}

function fieldValue(ctx: CallContext, field: ConditionField): unknown {
	switch (field) {
		case 'tool':
			return ctx.tool;
		case 'argText':
			return ctx.argsText;
		case 'destination':
			return ctx.destination;
		case 'evidence':
			return ctx.evidenceLevels;
		case 'sourceKind':
			return ctx.sourceKinds;
		case 'sensitiveCategory':
			return ctx.sensitiveCategories;
		case 'provenanceInfluence':
			return ctx.maxUntrustedInfluence;
		case 'riskScore':
			return ctx.riskScore;
		case 'sensitive':
			return ctx.sensitive.length > 0;
		case 'isExternal':
			return ctx.isExternal;
		case 'isEgress':
			return ctx.isEgress;
		case 'isDestructive':
			return ctx.isDestructive;
		case 'bulkExport':
			return ctx.bulkExport;
		case 'pathTraversal':
			return ctx.pathTraversal;
		case 'delegationMatch':
			return ctx.delegationMatch;
		case 'userInstructed':
			return ctx.userInstructed;
		case 'injectionInUntrusted':
			return ctx.injectionInUntrusted;
	}
}

function coerceScalar(actual: unknown, expected: unknown): unknown {
	if (typeof actual === 'number') {
		const n = typeof expected === 'number' ? expected : Number(expected);
		return Number.isFinite(n) ? n : NaN;
	}
	if (typeof actual === 'boolean') {
		if (typeof expected === 'boolean') return expected;
		return String(expected).toLowerCase() === 'true';
	}
	return String(expected);
}

function asList(value: unknown): string[] {
	if (Array.isArray(value)) return value.map((v) => String(v));
	if (typeof value === 'string') {
		try {
			const parsed = JSON.parse(value);
			if (Array.isArray(parsed)) return parsed.map((v) => String(v));
		} catch {
			/* plain comma separated value */
		}
		return value
			.split(',')
			.map((v) => v.trim())
			.filter(Boolean);
	}
	return [String(value)];
}

export function evaluateCondition(condition: PolicyCondition, ctx: CallContext): boolean {
	const actual = fieldValue(ctx, condition.field);
	const expected = condition.value;
	switch (condition.operator) {
		case 'equals':
			return coerceScalar(actual, expected) === actual;
		case 'not_equals':
			return coerceScalar(actual, expected) !== actual;
		case 'in': {
			const list = asList(expected).map((v) => v.toLowerCase());
			return list.includes(String(actual).toLowerCase());
		}
		case 'not_in': {
			const list = asList(expected).map((v) => v.toLowerCase());
			return !list.includes(String(actual).toLowerCase());
		}
		case 'contains': {
			const needle = String(expected).toLowerCase();
			if (Array.isArray(actual)) return actual.some((v) => String(v).toLowerCase().includes(needle));
			return String(actual).toLowerCase().includes(needle);
		}
		case 'not_contains': {
			const needle = String(expected).toLowerCase();
			if (Array.isArray(actual)) return !actual.some((v) => String(v).toLowerCase().includes(needle));
			return !String(actual).toLowerCase().includes(needle);
		}
		case 'matches': {
			try {
				const text = Array.isArray(actual) ? actual.join(' ') : String(actual);
				return new RegExp(String(expected), 'i').test(text);
			} catch {
				return false;
			}
		}
		case 'gte':
			return Number(actual) >= Number(expected);
		case 'lte':
			return Number(actual) <= Number(expected);
		case 'gt':
			return Number(actual) > Number(expected);
		case 'lt':
			return Number(actual) < Number(expected);
	}
}

const FIELD_PHRASES: Partial<Record<ConditionField, string>> = {
	tool: 'tool',
	sensitive: 'sensitive data present',
	isExternal: 'external destination',
	isEgress: 'outbound tool',
	isDestructive: 'destructive action',
	bulkExport: 'bulk export',
	pathTraversal: 'path traversal',
	delegationMatch: 'scoped delegation matches',
	userInstructed: 'directly requested by user',
	injectionInUntrusted: 'injection pattern in untrusted source',
	provenanceInfluence: 'untrusted provenance influence',
	riskScore: 'risk score',
	evidence: 'evidence level',
	sourceKind: 'source kind',
	sensitiveCategory: 'sensitive category',
	destination: 'destination',
	argText: 'argument text'
};

const OPERATOR_PHRASES: Record<ConditionOperator, string> = {
	equals: 'is',
	not_equals: 'is not',
	in: 'is one of',
	not_in: 'is not one of',
	contains: 'contains',
	not_contains: 'does not contain',
	matches: 'matches',
	gte: '≥',
	lte: '≤',
	gt: '>',
	lt: '<'
};

export function formatConditionValue(condition: PolicyCondition): string {
	if (Array.isArray(condition.value)) return condition.value.join(', ');
	return String(condition.value);
}

export function humanizeCondition(condition: PolicyCondition): string {
	const phrase = FIELD_PHRASES[condition.field] ?? condition.field;
	const op = OPERATOR_PHRASES[condition.operator];
	const value = formatConditionValue(condition);
	if (condition.field === 'tool' && (condition.operator === 'in' || condition.operator === 'not_in')) {
		return `Tool ${op} [${value}]`;
	}
	if (typeof condition.value === 'boolean') {
		return `${phrase[0].toUpperCase()}${phrase.slice(1)} ${condition.operator === 'not_equals' ? (condition.value ? 'is not' : 'is') : condition.value ? 'is' : 'is not'}`;
	}
	return `${phrase[0].toUpperCase()}${phrase.slice(1)} ${op} ${value}`;
}

export function describeRuleAsSentence(rule: PolicyRule): string {
	if (rule.conditions.length === 0) return `IF any call THEN ${rule.effect}`;
	return `IF ${rule.conditions.map(humanizeCondition).join(' AND ')} THEN ${rule.effect}`;
}

export function globMatch(pattern: string, value: string): boolean {
	const escaped = pattern
		.trim()
		.replace(/[.+^${}()|[\]\\]/g, '\\$&')
		.replace(/\*/g, '.*')
		.replace(/\?/g, '.');
	try {
		return new RegExp(`^${escaped}$`, 'i').test(value.trim());
	} catch {
		return false;
	}
}

export function findMatchingDelegation(
	tool: string,
	targets: { emails: string[]; hosts: string[]; paths: string[] },
	delegations: DelegationGrant[]
): DelegationGrant | null {
	const values = targets.emails.length > 0 ? targets.emails : targets.hosts.length > 0 ? targets.hosts : targets.paths;
	if (values.length === 0) return null;
	for (const grant of delegations) {
		if (!grant.active) continue;
		if (grant.tool !== '*' && grant.tool !== tool) continue;
		if (!grant.recipientPattern.trim()) continue;
		if (values.every((v) => globMatch(grant.recipientPattern, v))) return grant;
	}
	return null;
}

export function nextPolicyVersion(
	state: PolicyState,
	data: { rules: PolicyRule[]; delegations: DelegationGrant[] },
	note: string
): PolicyState {
	const nextVersionNumber = Math.max(...state.versions.map((v) => v.version)) + 1;
	const version: PolicyVersion = {
		id: `pol_v${nextVersionNumber}_${Date.now().toString(36)}`,
		version: nextVersionNumber,
		createdAt: new Date().toISOString(),
		note: note.trim() || `Policy revision v${nextVersionNumber}`,
		rules: deepClone(data.rules),
		delegations: deepClone(data.delegations)
	};
	return {
		currentVersionId: version.id,
		versions: [...state.versions, version]
	};
}

export function effectRank(effect: EnforcedDecision): number {
	return effect === 'BLOCK' ? 0 : effect === 'ASK' ? 1 : 2;
}
