import { useMemo } from 'react';
import {
	Background,
	BackgroundVariant,
	Controls,
	Handle,
	MarkerType,
	Panel,
	Position,
	ReactFlow,
	type Edge,
	type Node,
	type NodeProps
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { Inspection, ToolCallRecord } from '@/lib/types';
import { DECISION_META, EVIDENCE_META, formatPercent } from '@/lib/utils';

type TraceNodeData = {
	kicker: string;
	title: string;
	subtitle?: string;
	accent: string;
	influence?: number;
	width?: number;
	tinted?: boolean;
};

function TraceNodeCard({ data }: NodeProps) {
	const d = data as unknown as TraceNodeData;
	return (
		<div
			className="rounded-xl border border-slate-200 bg-surface shadow-sm"
			style={{
				width: d.width ?? 240,
				borderTop: `3px solid ${d.accent}`,
				backgroundColor: d.tinted
					? `color-mix(in srgb, ${d.accent} 9%, rgb(var(--surface)))`
					: 'rgb(var(--surface))'
			}}
		>
			<Handle type="target" position={Position.Left} className="!h-2 !w-2 !border-0 !bg-slate-300" />
			<div className="px-3 py-2.5">
				<div className="flex items-center justify-between gap-2">
					<span
						className="truncate text-[9px] font-bold uppercase tracking-[0.11em]"
						style={{ color: d.accent }}
					>
						{d.kicker}
					</span>
					{d.influence !== undefined ? (
						<span className="shrink-0 text-[10px] font-semibold tabular-nums text-slate-500">
							{formatPercent(d.influence, 0)}
						</span>
					) : null}
				</div>
				<div className="mt-1 line-clamp-2 text-[12.5px] font-semibold leading-snug text-navy">{d.title}</div>
				{d.subtitle ? <div className="mt-0.5 truncate text-[10.5px] text-slate-500">{d.subtitle}</div> : null}
				{d.influence !== undefined ? (
					<div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100">
						<div
							className="h-full rounded-full"
							style={{ width: `${Math.max(3, Math.round(d.influence * 100))}%`, backgroundColor: d.accent }}
						/>
					</div>
				) : null}
			</div>
			<Handle type="source" position={Position.Right} className="!h-2 !w-2 !border-0 !bg-slate-300" />
		</div>
	);
}

const nodeTypes = { trace: TraceNodeCard };

const CENTER_Y = 240;
const NODE_HALF = 44;

function columnStart(count: number, spacing: number): number {
	return CENTER_Y - NODE_HALF - ((count - 1) * spacing) / 2;
}

export function TraceGraph({ toolCall, inspection }: { toolCall: ToolCallRecord; inspection: Inspection }) {
	const graph = useMemo(() => {
		const nodes: Node<TraceNodeData>[] = [];
		const edges: Edge[] = [];
		const context = inspection.context;

		const sources = [...context.sourceInfluence]
			.filter((s) => s.influence >= 0.12 || s.injection)
			.sort((a, b) => Number(Boolean(b.injection)) - Number(Boolean(a.injection)) || b.influence - a.influence)
			.slice(0, 6);

		const args = [...context.provenance].sort((a, b) => b.maxInfluence - a.maxInfluence).slice(0, 4);

		const matchedRules = [...inspection.ruleMatches].sort((a, b) => {
			if (a.ruleId === inspection.winnerRuleId) return -1;
			if (b.ruleId === inspection.winnerRuleId) return 1;
			return a.priority - b.priority;
		});
		const rules =
			matchedRules.length > 0
				? matchedRules.slice(0, 2).map((r) => ({
						id: r.ruleId,
						name: r.ruleName,
						effect: r.effect,
						subtitle: `Priority ${r.priority}${r.ruleId === inspection.winnerRuleId ? ' · deciding rule' : ''}`
					}))
				: [
						{
							id: '__default_allow__',
							name: 'Default allow',
							effect: 'ALLOW' as const,
							subtitle: 'No restrictive rule matched'
						}
					];

		const sourceX = 0;
		const argX = 310;
		const ruleX = 630;
		const decisionX = 955;

		const sourceY = columnStart(sources.length, 108);
		const sourceIds = new Set<string>();
		sources.forEach((source, i) => {
			const id = `src_${source.sourceId}`;
			sourceIds.add(source.sourceId);
			nodes.push({
				id,
				type: 'trace',
				position: { x: sourceX, y: sourceY + i * 108 },
				data: {
					kicker: `SOURCE · ${source.evidence}${source.trust === 'untrusted' ? ' · UNTRUSTED' : ''}`,
					title: source.sourceLabel,
					subtitle: source.injection
						? `Injection signal: ${source.injection.pattern}`
						: source.kind.replace('_', ' '),
					accent: syntaxAccent(source),
					influence: source.influence,
					width: 250
				}
			});
		});

		const argY = columnStart(args.length, 104);
		const argNodeIds: string[] = [];
		args.forEach((arg, i) => {
			const id = `arg_${i}`;
			argNodeIds.push(id);
			nodes.push({
				id,
				type: 'trace',
				position: { x: argX, y: argY + i * 104 },
				data: {
					kicker: `ARGUMENT · ${arg.maxInfluence > 0 ? arg.maxInfluence >= 0.67 ? 'HIGH' : arg.maxInfluence >= 0.3 ? 'MEDIUM' : 'LOW' : 'NO MATCH'}`,
					title: arg.path,
					subtitle: `"${arg.value.length > 46 ? `${arg.value.slice(0, 45)}…` : arg.value}"`,
					accent: arg.dominantEvidence ? EVIDENCE_META[arg.dominantEvidence].hex : 'rgb(var(--slate-400))',
					influence: arg.maxInfluence,
					width: 250
				}
			});
		});

		const ruleY = columnStart(rules.length, 104);
		const ruleNodeIds: string[] = [];
		rules.forEach((rule, i) => {
			const id = `rule_${rule.id}`;
			ruleNodeIds.push(id);
			const meta = DECISION_META[rule.effect];
			nodes.push({
				id,
				type: 'trace',
				position: { x: ruleX, y: ruleY + i * 104 },
				data: {
					kicker: `SECURITY RULE · ${rule.effect}`,
					title: rule.name,
					subtitle: rule.subtitle,
					accent: meta.hex,
					width: 265,
					tinted: rule.id === inspection.winnerRuleId || rules.length === 1
				}
			});
		});

		const decisionMeta = DECISION_META[inspection.decision];
		nodes.push({
			id: 'decision',
			type: 'trace',
			position: { x: decisionX, y: CENTER_Y - NODE_HALF },
			data: {
				kicker: 'ENFORCED DECISION',
				title: `${inspection.decision} · risk ${inspection.riskScore}/100`,
				subtitle: `Policy v${inspection.policyVersion} · ${inspection.winnerRuleName}`,
				accent: decisionMeta.hex,
				width: 235,
				tinted: true
			}
		});

		args.forEach((arg, i) => {
			const argId = `arg_${i}`;
			arg.origins.forEach((origin) => {
				if (!sourceIds.has(origin.sourceId) || origin.influence < 0.12) return;
				const evidenceMeta = EVIDENCE_META[origin.evidence];
				const accent = origin.trust === 'untrusted' ? evidenceMeta.hex : 'rgb(var(--slate-500))';
				edges.push({
					id: `e_s_${origin.sourceId}_a_${i}`,
					source: `src_${origin.sourceId}`,
					target: argId,
					type: 'default',
					style: {
						stroke: accent,
						strokeWidth: 1.2 + origin.influence * 1.8,
						opacity: 0.45 + origin.influence * 0.55,
						strokeDasharray: origin.viaDecoded ? '5 3' : undefined
					},
					label: formatPercent(origin.influence, 0),
					labelStyle: { fill: 'rgb(var(--slate-500))', fontSize: 10, fontWeight: 700 },
					labelBgStyle: { fill: 'rgb(var(--surface))', fillOpacity: 0.94 },
					labelBgPadding: [4, 2],
					labelBgBorderRadius: 4,
					markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: accent }
				});
			});
		});

		const allRuleNodes = rules.map((rule, i) => ({ rule, nodeId: ruleNodeIds[i] }));
		const influentialArgs = args.filter((arg) => arg.maxInfluence >= 0.12);
		const argIndexes = (influentialArgs.length > 0 ? influentialArgs : args)
			.map((arg) => args.indexOf(arg))
			.filter((index) => index >= 0);

		allRuleNodes.forEach(({ rule, nodeId }) => {
			argIndexes.forEach((argIndex) => {
				edges.push({
					id: `e_a_${argIndex}_r_${nodeId}`,
					source: `arg_${argIndex}`,
					target: nodeId,
					type: 'default',
					style: { stroke: 'rgb(var(--graph-edge))', strokeWidth: 1.1, opacity: 0.55 },
					markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12, color: 'rgb(var(--graph-edge))' }
				});
			});
			const meta = DECISION_META[rule.effect];
			edges.push({
				id: `e_r_${nodeId}_decision`,
				source: nodeId,
				target: 'decision',
				type: 'default',
				style: { stroke: meta.hex, strokeWidth: 1.9, opacity: 0.85 },
				label: rule.effect,
				labelStyle: { fill: meta.hex, fontSize: 10, fontWeight: 700 },
				labelBgStyle: { fill: 'rgb(var(--surface))', fillOpacity: 0.94 },
				labelBgPadding: [4, 2],
				labelBgBorderRadius: 4,
				markerEnd: { type: MarkerType.ArrowClosed, width: 15, height: 15, color: meta.hex }
			});
		});

		return { nodes, edges };
	}, [inspection, toolCall]);

	if (inspection.context.provenance.length === 0 && inspection.context.sourceInfluence.length === 0) {
		return (
			<div className="flex h-[300px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 text-center">
				<p className="text-sm font-medium text-navy">No provenance recorded for this call</p>
				<p className="mt-1 text-xs text-slate-500">
					This inspection did not map any argument to a context source, so there is no source-to-decision graph to
					draw.
				</p>
			</div>
		);
	}

	return (
		<div className="h-[480px] w-full overflow-hidden rounded-xl border border-slate-200 bg-graph">
			<ReactFlow
				key={toolCall.id}
				nodes={graph.nodes}
				edges={graph.edges}
				nodeTypes={nodeTypes}
				fitView
				fitViewOptions={{ padding: 0.14, maxZoom: 1.05 }}
				minZoom={0.35}
				maxZoom={1.4}
				nodesDraggable={false}
				nodesConnectable={false}
				elementsSelectable={false}
				zoomOnScroll={false}
				zoomOnDoubleClick={false}
				panOnScroll={false}
				proOptions={{ hideAttribution: true }}
			>
				<Background variant={BackgroundVariant.Dots} gap={18} size={1} color="rgb(var(--graph-dot))" />
				<Controls showInteractive={false} className="!border-slate-200 !bg-surface !shadow-sm" />
				<Panel
					position="bottom-left"
					className="!m-2.5 rounded-lg border border-slate-200 bg-surface/95 px-2.5 py-1.5 shadow-sm"
				>
					<div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-500">
						<span className="font-semibold text-navy">Legend</span>
						{(['E0', 'E1', 'E2', 'E3'] as const).map((level) => (
							<span key={level} className="inline-flex items-center gap-1">
								<span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: EVIDENCE_META[level].hex }} />
								{level}
							</span>
						))}
						<span className="inline-flex items-center gap-1">
							<span className="inline-block w-3.5 border-t border-dashed border-slate-400" />
							decoded provenance
						</span>
					</div>
				</Panel>
			</ReactFlow>
		</div>
	);
}

function syntaxAccent(source: Inspection['context']['sourceInfluence'][number]): string {
	if (source.injection) return EVIDENCE_META.E3.hex;
	return EVIDENCE_META[source.evidence].hex;
}
