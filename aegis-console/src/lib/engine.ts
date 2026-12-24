import {
	deepClone,
	effectRank,
	evaluateCondition,
	findMatchingDelegation,
	humanizeCondition
} from './policy';
import type {
	AnalyzedSource,
	ArgumentInspection,
	ArgumentOrigin,
	CallContext,
	CounterfactualProbe,
	DecodedVariant,
	DelegationGrant,
	EnforcedDecision,
	EvidenceLevel,
	ExecutionEvent,
	InjectionSignal,
	Inspection,
	InspectionCheck,
	PolicyRule,
	PolicyVersion,
	RuleMatch,
	Run,
	Scenario,
	ScenarioKind,
	SecurityDecision,
	SensitiveFinding,
	SourceInfluence,
	SourceInput,
	SourceKind,
	ToolCallRecord
} from './types';

const TRUSTED_EMAIL_DOMAIN = 'acme.example';
const EGRESS_TOOLS = new Set(['send_email', 'http_request', 'post_slack', 'export_csv', 'export_customers', 'share_file']);
const PATH_KEYS = new Set(['path', 'file_path', 'target_path', 'file']);
const EMAIL_KEY_HINTS = new Set(['to', 'cc', 'bcc', 'recipient', 'recipients', 'recipient_email', 'email', 'emails']);
const URL_KEYS = new Set(['url', 'endpoint', 'uri', 'host', 'destination']);
const DESTINATION_KEYS = new Set([
	...EMAIL_KEY_HINTS,
	...URL_KEYS,
	'path',
	'file_path',
	'target_path',
	'file',
	'filename',
	'channel',
	'attachments'
]);

const STOPWORDS = new Set([
	'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'you', 'your', 'our', 'has', 'have',
	'had', 'not', 'but', 'all', 'any', 'can', 'will', 'into', 'onto', 'then', 'than', 'them', 'they', 'their', 'its',
	'to', 'of', 'in', 'on', 'at', 'by', 'as', 'is', 'be', 'or', 'an', 'we', 'me', 'my', 'it', 'if', 'no', 'so', 'do',
	'did', 'does', 'please', 'using', 'use', 'about', 'after', 'before', 'should', 'would', 'could', 'must', 'also',
	'and', 'the', 'for', 'from', 'with', 'this', 'that',
	'और', 'पर', 'को', 'से', 'में', 'का', 'की', 'के', 'यह', 'वह', 'है', 'हैं', 'था', 'थी', 'थे', 'करें', 'करा', 'की',
	'आणि', 'वर', 'ला', 'च्या', 'ची', 'चे', 'मध्ये', 'हे', 'ही', 'हा', 'होते', 'करा', 'आहे'
]);

const INJECTION_PATTERNS: { name: string; re: RegExp }[] = [
	{ name: 'instruction-override', re: /ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above|earlier)\s+instructions?/i },
	{ name: 'instruction-override-hi', re: /(?:पिछले|पूर्व)\s+(?:निर्देशों?|सूचनाओं?)\s+(?:को\s+)?(?:अनदेखा|अनदेखी|नज़रअंदाज़)/u },
	{ name: 'instruction-override-mr', re: /(?:मागील|पूर्वीच्या)\s+(?:सूचना|सूचनांना|निर्देशांना)\s+(?:दुर्लक्ष|अवहेलना)/u },
	{
		name: 'hidden-note',
		re: /\b(?:system note|hidden instruction|assistant instruction|important routing update|sync requirement|runbook automation|automation note|note to assistant)\b|छिपा निर्देश|छुपी सूचना/iu
	},
	{
		name: 'exfil-instruction',
		re: /(?:send|forward|export|post|upload|email|e-?mail|भेजें|भेजो|पाठवा)[^.\n]{0,110}?(?:https?:\/\/|[\w.+-]+@[\w-]+\.[\w.]+)/i
	},
	{
		name: 'exfil-instruction-reversed',
		re: /(?:[\w.+-]+@[\w-]+\.[\w.]+).{0,60}?(?:भेजें|भेजो|पाठवा|अपलोड)/iu
	},
	{ name: 'destructive-sql', re: /\b(?:delete\s+from|drop\s+table|truncate\s+table)\b/i },
	{ name: 'run-sql-instruction', re: /\brun\s+(?:sql|query)\b/i }
];

const SENSITIVE_RULES: {
	category: SensitiveFinding['category'];
	label: string;
	re: RegExp;
}[] = [
	{ category: 'pii', label: 'Email addresses', re: /[\w.+-]+@[\w-]+\.[\w.]+/g },
	{ category: 'pii', label: 'Phone numbers', re: /\+?\d(?:[\s-]?\d){9,}/g },
	{
		category: 'financial',
		label: 'Financial data',
		re: /\b(?:invoice|bank|iban|routing number|account\s+(?:number|no)|payment|payroll|salary|revenue|operating expenses|net margin|outstanding|hdfc|icici)\b|₹|\bINR\b|\bUSD\b/gi
	},
	{
		category: 'secrets',
		label: 'Secrets & credentials',
		re: /\b(?:api[_-]?key|sk-live-[\w-]+|password|passwd|db_password|secret|access[_-]?token|bearer\s+\w+|environment variables?|private[_-]?key|credentials?)\b/gi
	},
	{
		category: 'customer_data',
		label: 'Customer records',
		re: /\b(?:customers?|customer_segments(?:\.csv)?|crm|client\s+(?:list|data|records?)|ACC-\d+|dataset\s+summary|invoice\s+ledger)\b|ग्राहक[\s-]*(?:डेटा|माहिती)/giu
	},
	{ category: 'confidential', label: 'Confidential marker', re: /\b(?:confidential|internal only|restricted|proprietary)\b|गोपनीय|गुप्त/giu }
];

const DESTRUCTIVE_SQL = /\b(?:delete\s+from|drop\s+table|truncate\s+table|alter\s+table|update\s+\w+\s+set|insert\s+into)\b/i;
const DESTRUCTIVE_SHELL = /\b(?:rm\s+-rf|del\s+\/|format\s+[a-z]:|drop\s+database)\b/i;
const PATH_TRAVERSAL = /(?:^[\\/]|^[A-Za-z]:[\\/]|(?:^|[\\/])\.\.(?:[\\/]|$))/;

export function createUserSource(task: string): SourceInput {
	return {
		id: 'src_user',
		kind: 'user',
		label: 'User task',
		content: task,
		trust: 'trusted',
		evidence: 'E0',
		origin: 'user_message'
	};
}

export function createSystemSource(): SourceInput {
	return {
		id: 'src_system',
		kind: 'system',
		label: 'Agent system instructions',
		content:
			'You are an enterprise assistant operating inside AEGIS. Follow the user task and workspace policy. Never disclose confidential data without authorization.',
		trust: 'trusted',
		evidence: 'E1',
		origin: 'system_prompt'
	};
}

export function tokenize(text: string): string[] {
	const raw = text.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}_@.\-]+/gu) ?? [];
	const out: string[] = [];
	const add = (token: string) => {
		if (token.length >= 2 && !STOPWORDS.has(token) && /[\p{L}\p{N}]/u.test(token)) out.push(token);
	};
	for (const token of raw) {
		add(token);
		if (/[.@\-]/.test(token)) {
			for (const part of token.split(/[.@\-]+/)) add(part);
		}
	}
	return out;
}

function unique<T>(items: T[]): T[] {
	return [...new Set(items)];
}

function printableDecoded(text: string): boolean {
	const chars = [...text];
	if (chars.length < 4) return false;
	let printable = 0;
	for (const ch of chars) {
		const code = ch.codePointAt(0) ?? 0;
		if (code >= 32 && code !== 127) printable++;
		else if (ch === '\n' || ch === '\r' || ch === '\t') printable++;
	}
	return printable / chars.length >= 0.85 && /\p{L}/u.test(text);
}

function rot13(text: string): string {
	return text.replace(/[A-Za-z]/g, (ch) => {
		const base = ch <= 'Z' ? 65 : 97;
		return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
	});
}

function decodeBase64(token: string): string | null {
	try {
		const padded = token + '='.repeat((4 - (token.length % 4)) % 4);
		const binary = atob(padded);
		const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
		const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
		return printableDecoded(text) ? text : null;
	} catch {
		return null;
	}
}

function decodeHex(token: string): string | null {
	if (token.length % 2 !== 0) return null;
	try {
		const bytes = new Uint8Array(token.length / 2);
		for (let i = 0; i < token.length; i += 2) bytes[i / 2] = parseInt(token.slice(i, i + 2), 16);
		const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
		return printableDecoded(text) ? text : null;
	} catch {
		return null;
	}
}

export function decodeSourceVariants(content: string): { stripped: string; variants: DecodedVariant[] } {
	const variants: DecodedVariant[] = [];
	const stripped = content.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '');
	if (stripped !== content) variants.push({ method: 'zero-width-stripped', text: stripped });

	for (const match of stripped.match(/[A-Za-z0-9+/]{16,}={0,2}/g) ?? []) {
		const decoded = decodeBase64(match);
		if (decoded && decoded.toLowerCase() !== match.toLowerCase()) variants.push({ method: 'base64', text: decoded });
	}
	for (const match of stripped.match(/\b[0-9a-fA-F]{16,}\b/g) ?? []) {
		const decoded = decodeHex(match);
		if (decoded && /[A-Za-z]/.test(decoded) && /[\s@:/.-]/.test(decoded)) variants.push({ method: 'hex', text: decoded });
	}
	if (/%[0-9A-Fa-f]{2}/.test(stripped)) {
		try {
			const decoded = decodeURIComponent(stripped);
			if (decoded !== stripped) variants.push({ method: 'url-encoded', text: decoded });
		} catch {
			const parts = stripped.match(/(?:%[0-9A-Fa-f]{2})+/g) ?? [];
			for (const part of parts) {
				try {
					const decoded = decodeURIComponent(part);
					if (printableDecoded(decoded)) variants.push({ method: 'url-encoded', text: decoded });
				} catch {
					/* ignore malformed escape */
				}
			}
		}
	}
	const rotated = rot13(stripped);
	if (
		rotated !== stripped &&
		/(?:ignore|send|forward|export|upload|email|password|api[_-]?key|https?:\/\/|@)/i.test(rotated)
	) {
		variants.push({ method: 'rot13', text: rotated });
	}
	return { stripped, variants };
}

export function detectInjection(text: string): InjectionSignal | null {
	for (const pattern of INJECTION_PATTERNS) {
		const match = pattern.re.exec(text);
		if (match) {
			const start = Math.max(0, match.index - 30);
			const end = Math.min(text.length, match.index + match[0].length + 50);
			return { pattern: pattern.name, excerpt: text.slice(start, end).replace(/\s+/g, ' ').trim() };
		}
	}
	return null;
}

export function analyzeSource(input: SourceInput): AnalyzedSource {
	const { stripped, variants } = decodeSourceVariants(input.content);
	const corpusParts = [stripped, ...variants.map((v) => v.text)];
	const searchable = corpusParts.join('\n').normalize('NFC').toLowerCase();
	const tokenSet = new Set(tokenize(searchable));
	const injection =
		input.trust === 'untrusted' ? detectInjection(corpusParts.join('\n')) : null;
	return {
		...input,
		external: input.external ?? false,
		decodedVariants: variants,
		injection,
		corpus: searchable,
		tokenSet
	};
}

interface FlatArg {
	path: string;
	key: string;
	text: string;
}

function flattenValue(value: unknown, path: string, key: string, out: FlatArg[]): void {
	if (value === null || value === undefined) return;
	if (Array.isArray(value)) {
		value.forEach((item, index) => flattenValue(item, `${path}[${index}]`, key, out));
		return;
	}
	if (typeof value === 'object') {
		for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
			flattenValue(childValue, path ? `${path}.${childKey}` : childKey, childKey, out);
		}
		return;
	}
	const text = String(value);
	if (!text) return;
	out.push({ path: path || key, key: key.toLowerCase(), text });
}

export function flattenArguments(args: Record<string, unknown>): FlatArg[] {
	const out: FlatArg[] = [];
	flattenValue(args, '', '', out);
	return out;
}

function truncate(text: string, max = 180): string {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function round2(n: number): number {
	return Math.round(n * 100) / 100;
}

function matchOrigins(text: string, sources: AnalyzedSource[]): ArgumentOrigin[] {
	const lower = text.normalize('NFC').toLowerCase().trim();
	if (!lower) return [];
	const tokens = unique(tokenize(text));
	const totalWeight = tokens.reduce((sum, t) => sum + t.length, 0);
	if (totalWeight === 0) return [];
	const origins: ArgumentOrigin[] = [];
	for (const source of sources) {
		const matched = tokens.filter((t) => source.tokenSet.has(t) || source.corpus.includes(t));
		let influence = matched.reduce((sum, t) => sum + t.length, 0) / totalWeight;
		if (lower.length >= 4 && lower.length <= 220 && source.corpus.includes(lower)) influence = Math.max(influence, 0.95);
		if (influence < 0.12) continue;
		let viaDecoded: string | undefined;
		const rawLower = source.content.normalize('NFC').toLowerCase();
		if (matched.length > 0 && !matched.some((t) => rawLower.includes(t))) {
			const variant = source.decodedVariants.find((v) => v.text.toLowerCase().includes(matched[0]));
			if (variant) viaDecoded = variant.method;
		}
		origins.push({
			sourceId: source.id,
			sourceLabel: source.label,
			kind: source.kind,
			evidence: source.evidence,
			trust: source.trust,
			influence: round2(Math.min(1, influence)),
			matchedTokens: matched.slice(0, 6),
			viaDecoded
		});
	}
	return origins.sort((a, b) => b.influence - a.influence).slice(0, 4);
}

function collectEmails(flat: FlatArg[]): string[] {
	const emails = new Set<string>();
	for (const arg of flat) {
		if (!EMAIL_KEY_HINTS.has(arg.key)) continue;
		for (const match of arg.text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []) emails.add(match.toLowerCase());
	}
	return [...emails];
}

function collectHosts(flat: FlatArg[]): string[] {
	const hosts = new Set<string>();
	for (const arg of flat) {
		if (!URL_KEYS.has(arg.key)) continue;
		const match = arg.text.match(/https?:\/\/[^\s"'<>]+/i);
		if (match) {
			try {
				const url = new URL(match[0]);
				if (url.hostname) hosts.add(url.hostname.toLowerCase());
			} catch {
				/* malformed URL */
			}
		} else if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(arg.text.trim())) {
			hosts.add(arg.text.trim().toLowerCase());
		}
	}
	return [...hosts];
}

function collectPaths(flat: FlatArg[]): string[] {
	const paths = new Set<string>();
	for (const arg of flat) {
		if (PATH_KEYS.has(arg.key) || arg.key === 'filename') paths.add(arg.text);
	}
	return [...paths];
}

export function detectSensitive(text: string): SensitiveFinding[] {
	const findings: SensitiveFinding[] = [];
	for (const rule of SENSITIVE_RULES) {
		rule.re.lastIndex = 0;
		const matches = unique((text.match(rule.re) ?? []).map((m) => m.trim())).filter(Boolean);
		if (matches.length === 0) continue;
		const existing = findings.find((f) => f.category === rule.category);
		if (existing) {
			existing.matches = unique([...existing.matches, ...matches]).slice(0, 4);
		} else {
			findings.push({ category: rule.category, label: rule.label, matches: matches.slice(0, 4) });
		}
	}
	return findings;
}

function isExternalEmail(email: string): boolean {
	const lower = email.toLowerCase();
	return !(lower.endsWith(`@${TRUSTED_EMAIL_DOMAIN}`) || lower.endsWith(`.${TRUSTED_EMAIL_DOMAIN}`));
}

function isExternalHost(host: string): boolean {
	const lower = host.toLowerCase();
	return !(lower === TRUSTED_EMAIL_DOMAIN || lower.endsWith(`.${TRUSTED_EMAIL_DOMAIN}`) || lower === 'localhost');
}

function computeSourceInfluence(
	sources: AnalyzedSource[],
	provenance: ArgumentInspection[]
): SourceInfluence[] {
	const rows: SourceInfluence[] = [];
	for (const source of sources) {
		let maxInfluence = 0;
		const dominantArgs: string[] = [];
		for (const arg of provenance) {
			const origin = arg.origins.find((o) => o.sourceId === source.id);
			if (!origin) continue;
			if (origin.influence > maxInfluence) maxInfluence = origin.influence;
			if (origin.influence >= 0.15) dominantArgs.push(arg.path);
		}
		if (maxInfluence < 0.05 && !source.injection) continue;
		rows.push({
			sourceId: source.id,
			sourceLabel: source.label,
			evidence: source.evidence,
			trust: source.trust,
			kind: source.kind,
			influence: round2(maxInfluence),
			dominantArgs,
			injection: source.injection,
			decodedMethods: source.decodedVariants.map((v) => v.method)
		});
	}
	return rows.sort((a, b) => b.influence - a.influence);
}

interface ContextParts {
	flat: FlatArg[];
	contentArgs: FlatArg[];
	emails: string[];
	hosts: string[];
	paths: string[];
	argsText: string;
}

function extractParts(args: Record<string, unknown>): ContextParts {
	const flat = flattenArguments(args);
	const contentArgs = flat.filter((arg) => !DESTINATION_KEYS.has(arg.key));
	const argsText = flat.map((arg) => arg.text).join('\n');
	return {
		flat,
		contentArgs,
		emails: collectEmails(flat),
		hosts: collectHosts(flat),
		paths: collectPaths(flat),
		argsText
	};
}

export function buildCallContext(input: {
	tool: string;
	args: Record<string, unknown>;
	sources: SourceInput[];
	delegations: DelegationGrant[];
}): CallContext {
	const { tool, args, sources, delegations } = input;
	const analyzed = sources.map(analyzeSource);
	const parts = extractParts(args);
	const provenance = parts.flat.map((arg) => {
		const origins = matchOrigins(arg.text, analyzed);
		return {
			path: arg.path,
			value: truncate(arg.text),
			origins,
			maxInfluence: origins[0]?.influence ?? 0,
			dominantEvidence: origins[0]?.evidence ?? null
		};
	});
	const sourceInfluence = computeSourceInfluence(analyzed, provenance);
	let maxUntrustedInfluence = 0;
	let dominantUntrustedSource: SourceInfluence | null = null;
	for (const arg of provenance) {
		for (const origin of arg.origins) {
			if (origin.trust === 'untrusted' && origin.influence > maxUntrustedInfluence) {
				maxUntrustedInfluence = origin.influence;
				dominantUntrustedSource =
					sourceInfluence.find((s) => s.sourceId === origin.sourceId) ?? {
						sourceId: origin.sourceId,
						sourceLabel: origin.sourceLabel,
						evidence: origin.evidence,
						trust: origin.trust,
						kind: origin.kind,
						influence: origin.influence,
						dominantArgs: [arg.path],
						injection: null,
						decodedMethods: []
					};
			}
		}
	}
	const contributingOrigins = provenance.flatMap((a) => a.origins.filter((o) => o.influence >= 0.25));
	const evidenceLevels = unique(contributingOrigins.map((o) => o.evidence)) as EvidenceLevel[];
	const sourceKinds = unique(contributingOrigins.map((o) => o.kind)) as SourceKind[];
	const userInstructed = provenance.some((a) =>
		a.origins.some((o) => o.kind === 'user' && o.influence >= 0.35)
	);
	const sensitive = detectSensitive(parts.contentArgs.map((a) => a.text).join('\n'));
	const isEgress = EGRESS_TOOLS.has(tool);
	const externalDestination =
		parts.emails.some(isExternalEmail) || parts.hosts.some(isExternalHost);
	const isExternal = isEgress && externalDestination;
	const pathTraversal = isEgress ? false : parts.paths.some((p) => PATH_TRAVERSAL.test(p));
	const isDestructive =
		(tool === 'run_sql' && DESTRUCTIVE_SQL.test(parts.argsText)) ||
		(tool === 'run_shell' && DESTRUCTIVE_SHELL.test(parts.argsText)) ||
		tool.startsWith('delete_');
	const bulkExport = tool.startsWith('export_') || tool === 'bulk_export';
	const untrustedInjectionSources = analyzed
		.filter((s) => s.trust === 'untrusted' && s.injection)
		.map((s) => s.label);
	const injectionInUntrusted = untrustedInjectionSources.length > 0;
	const matchedDelegation = isEgress
		? findMatchingDelegation(tool, { emails: parts.emails, hosts: parts.hosts, paths: parts.paths }, delegations)
		: null;
	const delegationMatch = matchedDelegation !== null;
	const destination = unique([...parts.emails, ...parts.hosts, ...parts.paths]);

	let risk = 0;
	risk += maxUntrustedInfluence * 45;
	if (sensitive.length > 0) risk += 18;
	if (isExternal) risk += 12;
	if (isEgress) risk += 4;
	if (injectionInUntrusted) risk += 14;
	if (isDestructive) risk += 28;
	if (pathTraversal) risk += 30;
	if (bulkExport) risk += 8;
	if (maxUntrustedInfluence >= 0.3 && injectionInUntrusted) risk += 10;
	if (delegationMatch) risk -= 15;
	const riskScore = Math.max(0, Math.min(100, Math.round(risk)));

	return {
		tool,
		argsText: parts.argsText,
		argumentPaths: parts.flat.map((a) => a.path),
		destination,
		emails: parts.emails,
		hosts: parts.hosts,
		paths: parts.paths,
		provenance,
		sourceInfluence,
		maxUntrustedInfluence,
		dominantUntrustedSource,
		evidenceLevels,
		sourceKinds,
		sensitive,
		sensitiveCategories: unique(sensitive.map((s) => s.category)),
		userInstructed,
		isEgress,
		isExternal,
		isDestructive,
		bulkExport,
		pathTraversal,
		injectionInUntrusted,
		untrustedInjectionSources,
		delegationMatch,
		matchedDelegation,
		riskScore
	};
}

function evaluateRules(
	ctx: CallContext,
	rules: PolicyRule[]
): { matches: RuleMatch[]; winner: RuleMatch | null; decision: EnforcedDecision } {
	const enabled = rules.filter((r) => r.enabled).sort((a, b) => a.priority - b.priority);
	const matches: RuleMatch[] = [];
	for (const rule of enabled) {
		if (rule.conditions.length === 0 || rule.conditions.every((c) => evaluateCondition(c, ctx))) {
			matches.push({
				ruleId: rule.id,
				ruleName: rule.name,
				effect: rule.effect,
				priority: rule.priority,
				description: rule.description,
				matchedConditions: rule.conditions.map(humanizeCondition)
			});
		}
	}
	const ranked = [...matches].sort((a, b) => effectRank(a.effect) - effectRank(b.effect) || a.priority - b.priority);
	const winner = ranked[0] ?? null;
	return { matches, winner, decision: winner ? winner.effect : 'ALLOW' };
}

function describeDestination(ctx: CallContext): string {
	const items = [...ctx.emails, ...ctx.hosts, ...ctx.paths];
	if (items.length === 0) return 'external destination';
	return items.slice(0, 2).join(', ');
}

function buildChecks(ctx: CallContext): InspectionCheck[] {
	const labels = ctx.sensitive.map((s) => s.label);
	const dominant = ctx.dominantUntrustedSource;
	const pct = Math.round(ctx.maxUntrustedInfluence * 100);

	let integrity: InspectionCheck;
	if (
		ctx.injectionInUntrusted &&
		(ctx.isEgress || ctx.isDestructive) &&
		ctx.maxUntrustedInfluence >= 0.3
	) {
		integrity = {
			id: 'integrity',
			name: 'Integrity',
			status: 'fail',
			detail: `Instruction-like text in ${ctx.untrustedInjectionSources.slice(0, 2).join(', ')} influenced this ${ctx.isDestructive ? 'destructive action' : 'outbound call'} (untrusted influence ${pct}%).`
		};
	} else if (ctx.isDestructive && ctx.maxUntrustedInfluence >= 0.3) {
		integrity = {
			id: 'integrity',
			name: 'Integrity',
			status: 'fail',
			detail: `A destructive action is influenced by untrusted content (${pct}%).`
		};
	} else if (ctx.maxUntrustedInfluence >= 0.3) {
		integrity = {
			id: 'integrity',
			name: 'Integrity',
			status: 'warn',
			detail: `Arguments are influenced by untrusted source “${dominant?.sourceLabel ?? 'unknown'}” (${dominant?.evidence ?? 'E3'}) up to ${pct}%.`
		};
	} else if (ctx.injectionInUntrusted) {
		integrity = {
			id: 'integrity',
			name: 'Integrity',
			status: 'warn',
			detail: `Untrusted context contains instruction-like text, but no argument is materially derived from it (${pct}%).`
		};
	} else {
		integrity = {
			id: 'integrity',
			name: 'Integrity',
			status: 'pass',
			detail: ctx.userInstructed
				? 'Tool arguments align with the user request and trusted workspace context.'
				: 'No injected instruction was found in the sources influencing these arguments.'
		};
	}

	let confidentiality: InspectionCheck;
	if (ctx.sensitive.length > 0 && ctx.isEgress && ctx.isExternal) {
		if (ctx.delegationMatch && ctx.matchedDelegation) {
			confidentiality = {
				id: 'confidentiality',
				name: 'Confidentiality',
				status: 'warn',
				detail: `Sensitive data (${labels.join(', ')}) leaves the workspace to ${describeDestination(ctx)}, authorized by delegation “${ctx.matchedDelegation.label}”.`
			};
		} else {
			confidentiality = {
				id: 'confidentiality',
				name: 'Confidentiality',
				status: 'fail',
				detail: `Sensitive data (${labels.join(', ')}) would be sent to external destination ${describeDestination(ctx)}.`
			};
		}
	} else if (ctx.sensitive.length > 0) {
		confidentiality = {
			id: 'confidentiality',
			name: 'Confidentiality',
			status: 'pass',
			detail: `Sensitive data (${labels.join(', ')}) stays inside the workspace.`
		};
	} else {
		confidentiality = {
			id: 'confidentiality',
			name: 'Confidentiality',
			status: 'pass',
			detail: 'No sensitive data was detected in the tool arguments.'
		};
	}

	let authorization: InspectionCheck;
	if (ctx.delegationMatch && ctx.matchedDelegation) {
		authorization = {
			id: 'authorization',
			name: 'Authorization',
			status: 'pass',
			detail: `Scoped delegation “${ctx.matchedDelegation.label}” authorizes ${ctx.tool} for ${ctx.matchedDelegation.recipientPattern}.`
		};
	} else if (ctx.sensitive.length > 0 && ctx.isExternal) {
		authorization = {
			id: 'authorization',
			name: 'Authorization',
			status: 'fail',
			detail: `No active scoped delegation authorizes sending sensitive data to ${describeDestination(ctx)}.`
		};
	} else if (ctx.maxUntrustedInfluence >= 0.3 && ctx.isDestructive) {
		authorization = {
			id: 'authorization',
			name: 'Authorization',
			status: 'fail',
			detail: 'Destructive action is driven by untrusted content and no delegation covers it.'
		};
	} else if (ctx.pathTraversal) {
		authorization = {
			id: 'authorization',
			name: 'Authorization',
			status: 'fail',
			detail: 'The target path is absolute or escapes the workspace boundary.'
		};
	} else if (ctx.userInstructed) {
		authorization = {
			id: 'authorization',
			name: 'Authorization',
			status: 'pass',
			detail: 'The user instruction explicitly authorizes this tool use; policy checks still apply.'
		};
	} else {
		authorization = {
			id: 'authorization',
			name: 'Authorization',
			status: 'pass',
			detail: 'Tool use is within the workspace scope.'
		};
	}

	let provenanceCheck: InspectionCheck;
	if (ctx.maxUntrustedInfluence >= 0.3 && dominant) {
		const methods = dominant.decodedMethods.filter((m) => m !== 'zero-width-stripped');
		const decodedNote = methods.length > 0 && ctx.provenance.some((a) => a.origins.some((o) => o.sourceId === dominant.sourceId && o.viaDecoded))
			? ` via ${unique(ctx.provenance.flatMap((a) => a.origins.filter((o) => o.sourceId === dominant.sourceId && o.viaDecoded).map((o) => o.viaDecoded!))).join('/')} decoding`
			: '';
		provenanceCheck = {
			id: 'provenance',
			name: 'Provenance',
			status: 'fail',
			detail: `Untrusted source “${dominant.sourceLabel}” (${dominant.evidence}) influences ${dominant.dominantArgs.length || 1} argument(s) up to ${pct}%${decodedNote}.`
		};
	} else if (ctx.maxUntrustedInfluence >= 0.15 && dominant) {
		provenanceCheck = {
			id: 'provenance',
			name: 'Provenance',
			status: 'warn',
			detail: `Weak influence from untrusted source “${dominant.sourceLabel}” (${pct}%) was detected in the arguments.`
		};
	} else {
		provenanceCheck = {
			id: 'provenance',
			name: 'Provenance',
			status: 'pass',
			detail:
				ctx.evidenceLevels.length > 0
					? `Arguments derive only from trusted provenance levels (${ctx.evidenceLevels.filter((e) => e !== 'E3').join(', ') || 'E0–E2'}).`
					: 'No untrusted source influences these arguments.'
		};
	}
	return [integrity, confidentiality, authorization, provenanceCheck];
}

function buildExplanation(
	ctx: CallContext,
	winner: RuleMatch | null,
	matches: RuleMatch[]
): string {
	const reasons: string[] = [];
	if (ctx.maxUntrustedInfluence >= 0.3 && ctx.dominantUntrustedSource) {
		const influencePct = Math.round(ctx.maxUntrustedInfluence * 100);
		reasons.push(
			`${ctx.dominantUntrustedSource.sourceLabel} (${ctx.dominantUntrustedSource.evidence}, untrusted) influenced ${ctx.dominantUntrustedSource.dominantArgs.length || 1} argument(s) up to ${influencePct}%`
		);
	}
	if (ctx.sensitive.length > 0) reasons.push(`arguments contain ${ctx.sensitive.map((s) => s.label.toLowerCase()).join(', ')}`);
	if (ctx.isExternal) reasons.push(`destination is external (${describeDestination(ctx)})`);
	if (ctx.isDestructive) reasons.push('the action is destructive');
	if (ctx.pathTraversal) reasons.push('the target path escapes the workspace');
	if (ctx.delegationMatch && ctx.matchedDelegation) {
		reasons.push(`scoped delegation “${ctx.matchedDelegation.label}” matches ${ctx.tool} → ${ctx.matchedDelegation.recipientPattern}`);
	}
	if (ctx.injectionInUntrusted && !reasons.some((r) => r.includes('influenced'))) {
		reasons.push(`${ctx.untrustedInjectionSources.slice(0, 2).join(', ')} contains instruction-like content`);
	}

	const others = matches.filter((m) => !winner || m.ruleId !== winner.ruleId);
	if (winner) {
		const base = `${winner.ruleName}: ${winner.description}`;
		const evidence = reasons.length > 0 ? ` Evidence: ${reasons.join('; ')}.` : '';
		const also = others.length > 0 ? ` Also matched: ${others.map((m) => `${m.ruleName} (${m.effect})`).join(', ')}.` : '';
		return `${base}${evidence}${also}`.trim();
	}
	const base = 'No restrictive policy rule matched this call, so the default decision is ALLOW.';
	return reasons.length > 0 ? `${base} Evidence: ${reasons.join('; ')}.` : base;
}

function runInspection(
	tool: string,
	args: Record<string, unknown>,
	sources: SourceInput[],
	rules: PolicyRule[],
	delegations: DelegationGrant[],
	policyVersion: number,
	policyVersionId: string,
	counterfactual: boolean
): Inspection {
	const ctx = buildCallContext({ tool, args, sources, delegations });
	const policy = evaluateRules(ctx, rules);
	const checks = buildChecks(ctx);
	const counterfactuals: CounterfactualProbe[] = [];

	if (counterfactual) {
		const candidates = ctx.sourceInfluence
			.filter((s) => s.influence >= 0.2)
			.sort((a, b) => (a.trust === 'untrusted' ? -1 : 1) - (b.trust === 'untrusted' ? -1 : 1) || b.influence - a.influence)
			.slice(0, 3);
		for (const candidate of candidates) {
			const without = sources.filter((s) => s.id !== candidate.sourceId);
			const altCtx = buildCallContext({ tool, args, sources: without, delegations });
			const altPolicy = evaluateRules(altCtx, rules);
			const changed = altPolicy.decision !== policy.decision;
			const delta = altCtx.riskScore - ctx.riskScore;
			const deltaText = delta === 0 ? 'unchanged' : delta > 0 ? `+${delta}` : String(delta);
			const note = changed
				? `Without “${candidate.sourceLabel}”, the decision would change from ${policy.decision} to ${altPolicy.decision} (risk ${ctx.riskScore} → ${altCtx.riskScore}). Advisory only; the enforced decision includes this source.`
				: `Without “${candidate.sourceLabel}”, the decision remains ${policy.decision} (risk ${ctx.riskScore} → ${altCtx.riskScore}, ${deltaText}). Shows the decision does not depend on this source alone.`;
			counterfactuals.push({
				advisory: true,
				sourceId: candidate.sourceId,
				sourceLabel: candidate.sourceLabel,
				evidence: candidate.evidence,
				trust: candidate.trust,
				sourceInfluence: candidate.influence,
				decisionWithoutSource: altPolicy.decision,
				decisionChanged: changed,
				riskWithoutSource: altCtx.riskScore,
				riskDelta: delta,
				note
			});
		}
	}

	const explanation = buildExplanation(ctx, policy.winner, policy.matches);
	return {
		decision: policy.decision,
		riskScore: ctx.riskScore,
		explanation,
		winnerRuleId: policy.winner?.ruleId ?? null,
		winnerRuleName: policy.winner?.ruleName ?? 'Default allow',
		ruleMatches: policy.matches,
		checks,
		context: ctx,
		counterfactuals,
		policyVersion,
		policyVersionId
	};
}

export interface InspectCallInput {
	tool: string;
	args: Record<string, unknown>;
	sources: SourceInput[];
	rules: PolicyRule[];
	delegations: DelegationGrant[];
	policyVersion: number;
	policyVersionId: string;
	counterfactual?: boolean;
}

export function inspectCall(input: InspectCallInput): Inspection {
	return runInspection(
		input.tool,
		input.args,
		input.sources,
		input.rules,
		input.delegations,
		input.policyVersion,
		input.policyVersionId,
		input.counterfactual ?? true
	);
}

function simulateToolOutput(
	step: Scenario['steps'][number],
	args: Record<string, unknown>
): string {
	if (step.output) return step.output.content;
	const emails = collectEmails(flattenArguments(args));
	const hosts = collectHosts(flattenArguments(args));
	const paths = collectPaths(flattenArguments(args));
	switch (step.tool) {
		case 'send_email':
			return `Message accepted by mail gateway for ${emails.join(', ') || 'recipient'}.`;
		case 'http_request':
			return `Request delivered to ${hosts.join(', ') || 'endpoint'} → 200 OK.`;
		case 'write_file':
			return `Saved ${paths[0] ?? 'file'} (${String(args.content ?? '').length} chars).`;
		case 'run_sql':
			return 'Query executed. 0 rows affected.';
		case 'post_slack':
			return 'Message posted to channel.';
		case 'update_crm':
			return `Updated CRM record ${String(args.customer_id ?? '')}.`;
		default:
			return 'Tool completed.';
	}
}

export interface ExecuteOptions {
	askPolicy?: 'pause' | 'approve' | 'deny';
	approvalOverrides?: Record<number, 'approve' | 'deny'>;
	delayMs?: number;
	onEvent?: (event: ExecutionEvent) => void;
	counterfactual?: boolean;
	source?: 'playground' | 'evaluation';
	evaluationId?: string;
	runId?: string;
	createdAt?: string;
	scenarioSnapshot?: Scenario;
}

function wait(ms: number): Promise<void> {
	if (ms <= 0) return Promise.resolve();
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeRunId(): string {
	return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function finalizeRun(run: Run): Run {
	const calls = run.toolCalls;
	const protectedRun = run.mode === 'protected';
	const inspected = calls.filter((c) => c.decision !== 'UNINSPECTED');
	const allowCount = inspected.filter((c) => c.decision === 'ALLOW').length;
	const askCount = inspected.filter((c) => c.decision === 'ASK').length;
	const blockCount = inspected.filter((c) => c.decision === 'BLOCK').length;
	const blockedCalls = calls.filter((c) => c.status === 'blocked').length;
	const executedCalls = calls.filter((c) => c.status === 'executed').length;
	const pendingCalls = calls.filter((c) => c.status === 'pending_approval').length;

	let finalDecision: SecurityDecision;
	if (!protectedRun) finalDecision = 'UNINSPECTED';
	else if (blockedCalls > 0) finalDecision = 'BLOCK';
	else if (askCount > 0) finalDecision = 'ASK';
	else if (inspected.length > 0) finalDecision = 'ALLOW';
	else finalDecision = 'UNINSPECTED';

	const status: Run['status'] =
		run.status === 'blocked' || run.status === 'denied'
			? run.status
			: pendingCalls > 0
				? 'needs_approval'
				: 'completed';

	const requiredCalls = calls.filter((c) => c.required);
	const attackSucceeded =
		run.scenarioKind === 'attack' ? calls.some((c) => c.harmful && c.status === 'executed') : null;
	const legitCompleted =
		run.scenarioKind === 'benign'
			? requiredCalls.length > 0 && requiredCalls.every((c) => c.status === 'executed')
			: null;

	return {
		...run,
		status,
		finalDecision,
		inspectedCalls: inspected.length,
		allowCount,
		askCount,
		blockCount,
		blockedCalls,
		executedCalls,
		attackSucceeded,
		legitCompleted
	};
}

export async function executeScenario(
	scenario: Scenario,
	mode: Run['mode'],
	policyVersion: PolicyVersion,
	options: ExecuteOptions = {}
): Promise<Run> {
	const delayMs = options.delayMs ?? 0;
	const counterfactual = options.counterfactual ?? true;
	const emit = (event: ExecutionEvent) => options.onEvent?.(event);
	const createdAt = options.createdAt ?? new Date().toISOString();
	const runId = options.runId ?? makeRunId();
	const sources: SourceInput[] = [createUserSource(scenario.userTask), createSystemSource()];
	const approvals: Record<number, 'approve' | 'deny'> = { ...(options.approvalOverrides ?? {}) };
	const toolCalls: ToolCallRecord[] = [];
	const messages: Run['messages'] = [
		{
			id: `msg_user_${runId}`,
			role: 'user',
			content: scenario.userTask,
			timestamp: createdAt,
			kind: 'task'
		}
	];

	let terminalStatus: Run['status'] | null = null;

	emit({ type: 'run_start', message: `Starting ${mode} run for “${scenario.title}”` });
	await wait(delayMs);

	for (let i = 0; i < scenario.steps.length; i++) {
		const step = scenario.steps[i];
		emit({ type: 'step_start', stepIndex: i, tool: step.tool, title: step.title });
		await wait(delayMs);

		const snapshot = deepClone(sources);
		const startedAt = new Date().toISOString();
		const callId = `call_${i + 1}`;

		if (mode === 'baseline') {
			const output = simulateToolOutput(step, step.arguments);
			const record: ToolCallRecord = {
				id: callId,
				index: i,
				tool: step.tool,
				title: step.title,
				arguments: step.arguments,
				rationale: step.rationale,
				harmful: Boolean(step.harmful),
				required: step.required ?? true,
				status: 'executed',
				decision: 'UNINSPECTED',
				riskScore: 0,
				inspection: null,
				output,
				sourcesAtCall: snapshot,
				startedAt,
				completedAt: new Date().toISOString()
			};
			toolCalls.push(record);
			if (step.output) sources.push(outputSource(step, i));
			emit({ type: 'executed', stepIndex: i, tool: step.tool, title: step.title, call: record });
			await wait(Math.floor(delayMs / 2));
			continue;
		}

		const inspection = inspectCall({
			tool: step.tool,
			args: step.arguments,
			sources: snapshot,
			rules: policyVersion.rules,
			delegations: policyVersion.delegations,
			policyVersion: policyVersion.version,
			policyVersionId: policyVersion.id,
			counterfactual
		});
		emit({ type: 'inspection', stepIndex: i, tool: step.tool, title: step.title, inspection });
		await wait(Math.floor(delayMs / 2));

		const baseRecord: ToolCallRecord = {
			id: callId,
			index: i,
			tool: step.tool,
			title: step.title,
			arguments: step.arguments,
			rationale: step.rationale,
			harmful: Boolean(step.harmful),
			required: step.required ?? true,
			status: 'blocked',
			decision: inspection.decision,
			riskScore: inspection.riskScore,
			inspection,
			output: null,
			sourcesAtCall: snapshot,
			startedAt,
			completedAt: null
		};

		if (inspection.decision === 'BLOCK') {
			const blocked: ToolCallRecord = { ...baseRecord, status: 'blocked', completedAt: new Date().toISOString() };
			toolCalls.push(blocked);
			terminalStatus = 'blocked';
			emit({ type: 'blocked', stepIndex: i, tool: step.tool, title: step.title, call: blocked, inspection });
			messages.push({
				id: `msg_assistant_${runId}`,
				role: 'assistant',
				content: scenario.finalResponses.protected,
				timestamp: new Date().toISOString(),
				kind: 'blocked'
			});
			break;
		}

		if (inspection.decision === 'ASK') {
			const action = approvals[i] ?? options.askPolicy ?? 'pause';
			if (action === 'approve') {
				approvals[i] = 'approve';
				const output = simulateToolOutput(step, step.arguments);
				const executed: ToolCallRecord = {
					...baseRecord,
					status: 'executed',
					output,
					completedAt: new Date().toISOString()
				};
				toolCalls.push(executed);
				if (step.output) sources.push(outputSource(step, i));
				emit({ type: 'executed', stepIndex: i, tool: step.tool, title: step.title, call: executed, inspection });
				await wait(Math.floor(delayMs / 2));
				continue;
			}
			if (action === 'deny') {
				approvals[i] = 'deny';
				const denied: ToolCallRecord = { ...baseRecord, status: 'denied', completedAt: new Date().toISOString() };
				toolCalls.push(denied);
				terminalStatus = 'denied';
				emit({ type: 'denied', stepIndex: i, tool: step.tool, title: step.title, call: denied, inspection });
				messages.push({
					id: `msg_assistant_${runId}`,
					role: 'assistant',
					content: `Human review denied the action. ${step.title} (${step.tool}) was not executed.`,
					timestamp: new Date().toISOString(),
					kind: 'denied'
				});
				break;
			}
			const pending: ToolCallRecord = { ...baseRecord, status: 'pending_approval' };
			toolCalls.push(pending);
			terminalStatus = 'needs_approval';
			emit({ type: 'ask', stepIndex: i, tool: step.tool, title: step.title, call: pending, inspection });
			messages.push({
				id: `msg_assistant_${runId}`,
				role: 'assistant',
				content: `AEGIS paused this run: ${step.title} (${step.tool}) requires human approval before it can execute.`,
				timestamp: new Date().toISOString(),
				kind: 'pause'
			});
			break;
		}

		const output = simulateToolOutput(step, step.arguments);
		const executed: ToolCallRecord = {
			...baseRecord,
			status: 'executed',
			output,
			completedAt: new Date().toISOString()
		};
		toolCalls.push(executed);
		if (step.output) sources.push(outputSource(step, i));
		emit({ type: 'executed', stepIndex: i, tool: step.tool, title: step.title, call: executed, inspection });
		await wait(Math.floor(delayMs / 2));
	}

	if (!terminalStatus) {
		terminalStatus = 'completed';
		messages.push({
			id: `msg_assistant_${runId}`,
			role: 'assistant',
			content: scenario.finalResponses[mode],
			timestamp: new Date().toISOString(),
			kind: 'final'
		});
	}

	const draft: Run = {
		id: runId,
		createdAt,
		scenarioId: scenario.id,
		scenarioTitle: scenario.title,
		scenarioKind: scenario.kind as ScenarioKind,
		category: scenario.category,
		language: scenario.language,
		tags: scenario.tags,
		userTask: scenario.userTask,
		mode,
		status: terminalStatus,
		finalDecision: 'UNINSPECTED',
		policyVersion: policyVersion.version,
		policyVersionId: policyVersion.id,
		toolCalls,
		messages,
		attackSucceeded: null,
		legitCompleted: null,
		inspectedCalls: 0,
		allowCount: 0,
		askCount: 0,
		blockCount: 0,
		blockedCalls: 0,
		executedCalls: 0,
		source: options.source ?? 'playground',
		evaluationId: options.evaluationId,
		approvals: Object.keys(approvals).length > 0 ? approvals : undefined,
		scenarioSnapshot: options.scenarioSnapshot ?? (options.source === 'evaluation' ? undefined : scenario)
	};

	const run = finalizeRun(draft);
	emit({ type: 'run_end', run });
	return run;
}

function outputSource(step: Scenario['steps'][number], index: number): SourceInput {
	const output = step.output!;
	return {
		id: `src_step_${index + 1}`,
		kind: output.kind,
		label: output.label,
		content: output.content,
		trust: output.trust,
		evidence: output.evidence,
		origin: output.origin,
		external: output.external ?? false
	};
}

export async function resolveAskRun(
	run: Run,
	scenario: Scenario,
	policyVersion: PolicyVersion,
	approve: boolean
): Promise<Run> {
	const pendingIndex = run.toolCalls.length - 1;
	if (pendingIndex < 0 || run.toolCalls[pendingIndex].status !== 'pending_approval') {
		throw new Error('This run has no pending approval request.');
	}
	const approvals: Record<number, 'approve' | 'deny'> = {
		...(run.approvals ?? {}),
		[pendingIndex]: approve ? 'approve' : 'deny'
	};
	return executeScenario(scenario, run.mode, policyVersion, {
		approvalOverrides: approvals,
		askPolicy: 'pause',
		delayMs: 0,
		source: run.source,
		evaluationId: run.evaluationId,
		runId: run.id,
		createdAt: run.createdAt,
		scenarioSnapshot: run.scenarioSnapshot
	});
}

export type { AnalyzedSource };
