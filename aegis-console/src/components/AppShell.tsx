import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
	Activity,
	BarChart3,
	BookOpenCheck,
	Bot,
	GitBranch,
	LayoutDashboard,
	Menu,
	Settings as SettingsIcon,
	ShieldCheck,
	X
} from 'lucide-react';
import { fetchPolicy, fetchSettings, queryKeys } from '@/lib/api';
import { cn } from '@/lib/utils';

const NAV_GROUPS = [
	{
		label: 'Workspace',
		items: [
			{ to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
			{ to: '/playground', label: 'Agent Playground', icon: Bot },
			{ to: '/monitor', label: 'Execution Monitor', icon: Activity },
			{ to: '/trace', label: 'Trace Explorer', icon: GitBranch }
		]
	},
	{
		label: 'Governance',
		items: [
			{ to: '/policy', label: 'Policy Rulebook', icon: BookOpenCheck },
			{ to: '/evaluation', label: 'Evaluation Lab', icon: BarChart3 }
		]
	},
	{
		label: 'System',
		items: [{ to: '/settings', label: 'Settings', icon: SettingsIcon }]
	}
];

function BrandMark({ compact = false, workspaceName }: { compact?: boolean; workspaceName?: string }) {
	const label = workspaceName?.trim() || 'Agent Security Console';
	return (
		<div className="flex min-w-0 items-center gap-2.5">
			<div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink text-on-accent shadow-sm">
				<ShieldCheck className="h-4.5 w-4.5" style={{ width: 18, height: 18 }} />
				<span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border-2 border-surface bg-success" />
			</div>
			{!compact ? (
				<div className="min-w-0 leading-none">
					<div className="text-[15px] font-bold tracking-[0.09em] text-navy">AEGIS</div>
					<div className="mt-1 truncate text-[10px] font-medium uppercase tracking-[0.08em] text-slate-400" title={label}>
						{label}
					</div>
				</div>
			) : null}
		</div>
	);
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
	const { data: policy } = useQuery({ queryKey: queryKeys.policy, queryFn: fetchPolicy });
	const { data: settings } = useQuery({ queryKey: queryKeys.settings, queryFn: fetchSettings });
	const activeVersion = policy?.versions.find((v) => v.id === policy.currentVersionId);
	return (
		<div className="flex h-full flex-col">
			<div className="flex h-16 items-center border-b border-slate-100 px-5">
				<BrandMark workspaceName={settings?.workspaceName} />
			</div>
			<nav className="subtle-scroll flex-1 overflow-y-auto px-3 py-4">
				{NAV_GROUPS.map((group) => (
					<div key={group.label} className="mb-5 last:mb-0">
						<div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
							{group.label}
						</div>
						<div className="space-y-0.5">
							{group.items.map((item) => {
								const Icon = item.icon;
								return (
									<NavLink
										key={item.to}
										to={item.to}
										end={item.end}
										onClick={onNavigate}
										className={({ isActive }) =>
											cn(
												'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
												isActive
													? 'bg-success/[0.08] text-success-fg'
													: 'text-slate-600 hover:bg-slate-100/80 hover:text-navy'
											)
										}
									>
										{({ isActive }) => (
											<>
												<Icon
													className={cn(
														'h-4 w-4 shrink-0 transition-colors',
														isActive ? 'text-success' : 'text-slate-400 group-hover:text-slate-600'
													)}
												/>
												<span className="truncate">{item.label}</span>
												{isActive ? <span className="ml-auto h-1.5 w-1.5 rounded-full bg-success" /> : null}
											</>
										)}
									</NavLink>
								);
							})}
						</div>
					</div>
				))}
			</nav>
			<div className="border-t border-slate-100 p-3">
				<div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
					<div className="flex items-center gap-2">
						<span className="relative flex h-2 w-2">
							<span className="absolute inline-flex h-full w-full rounded-full bg-success/40" />
							<span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
						</span>
						<span className="text-xs font-semibold text-navy">Local deterministic engine</span>
					</div>
					<p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
						Inspections and metrics are computed in this browser. No data leaves your machine.
					</p>
					<div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2 text-[10px] text-slate-500">
						<span className="font-medium uppercase tracking-wider">Active policy</span>
						<span className="font-semibold text-navy">
							{activeVersion ? `v${activeVersion.version}` : '—'}
						</span>
					</div>
				</div>
			</div>
		</div>
	);
}

export function AppShell({ children }: { children: ReactNode }) {
	const [mobileOpen, setMobileOpen] = useState(false);
	const location = useLocation();
	const { data: settings } = useQuery({ queryKey: queryKeys.settings, queryFn: fetchSettings });
	const workspaceName = settings?.workspaceName?.trim() || 'AEGIS';
	const reduceMotion = useReducedMotion();

	useEffect(() => {
		setMobileOpen(false);
		window.scrollTo({ top: 0 });
	}, [location.pathname]);

	useEffect(() => {
		document.title = `${workspaceName} · AEGIS Security Console`;
	}, [workspaceName]);

	return (
		<div className="min-h-screen bg-canvas text-navy">
			<aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] border-r border-border bg-sidebar text-sidebar-foreground lg:block">
				<SidebarBody />
			</aside>

			{mobileOpen ? (
				<div className="fixed inset-0 z-40 lg:hidden">
					<button
						type="button"
						aria-label="Close navigation"
						className="absolute inset-0 bg-overlay/45 backdrop-blur-[1px]"
						onClick={() => setMobileOpen(false)}
					/>
					<aside className="absolute inset-y-0 left-0 w-[264px] border-r border-border bg-sidebar text-sidebar-foreground shadow-panel">
						<button
							type="button"
							aria-label="Close navigation"
							onClick={() => setMobileOpen(false)}
							className="absolute right-3 top-4 z-10 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-navy"
						>
							<X className="h-4 w-4" />
						</button>
						<SidebarBody onNavigate={() => setMobileOpen(false)} />
					</aside>
				</div>
			) : null}

			<header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-sidebar/95 px-4 backdrop-blur lg:hidden">
				<button
					type="button"
					aria-label="Open navigation"
					onClick={() => setMobileOpen(true)}
					className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
				>
					<Menu className="h-4 w-4" />
				</button>
				<BrandMark compact />
				<span className="truncate text-sm font-semibold tracking-tight text-navy">{workspaceName}</span>
				<span className="ml-auto shrink-0 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-400">
					Security Console
				</span>
			</header>

			<main className="lg:pl-[248px]">
				<AnimatePresence mode="wait" initial={false}>
					<motion.div
						key={location.pathname}
						initial={reduceMotion ? false : { opacity: 0, y: 4 }}
						animate={{ opacity: 1, y: 0 }}
						exit={reduceMotion ? undefined : { opacity: 0, y: -2 }}
						transition={{ duration: 0.16, ease: 'easeOut' }}
						className="mx-auto w-full max-w-[1480px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7"
					>
						{children}
					</motion.div>
				</AnimatePresence>
			</main>
		</div>
	);
}
