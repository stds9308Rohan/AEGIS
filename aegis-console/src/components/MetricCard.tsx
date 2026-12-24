import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type Accent = 'green' | 'blue' | 'amber' | 'red' | 'navy';

const ACCENTS: Record<Accent, { icon: string; bar: string }> = {
	green: { icon: 'bg-success/10 text-success-fg border-success/15', bar: 'bg-success' },
	blue: { icon: 'bg-info/10 text-info-fg border-info/15', bar: 'bg-info' },
	amber: { icon: 'bg-warning/10 text-warning-fg border-warning/20', bar: 'bg-warning' },
	red: { icon: 'bg-danger/10 text-danger-fg border-danger/20', bar: 'bg-danger' },
	navy: { icon: 'bg-ink/5 text-navy border-ink/10', bar: 'bg-ink' }
};

export function MetricCard({
	label,
	value,
	hint,
	icon,
	accent = 'green',
	footer,
	className
}: {
	label: string;
	value: ReactNode;
	hint?: ReactNode;
	icon?: ReactNode;
	accent?: Accent;
	footer?: ReactNode;
	className?: string;
}) {
	const a = ACCENTS[accent];
	return (
		<Card className={cn('relative overflow-hidden p-5', className)}>
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<div className="text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-500">{label}</div>
					<div className="mt-2 text-3xl font-semibold leading-none tracking-tight text-navy tabular-nums">{value}</div>
				</div>
				{icon ? (
					<div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border [&_svg]:h-4 [&_svg]:w-4', a.icon)}>
						{icon}
					</div>
				) : null}
			</div>
			{hint ? <div className="mt-2.5 text-xs leading-relaxed text-slate-500">{hint}</div> : null}
			{footer ? <div className="mt-3.5">{footer}</div> : null}
			<div className={cn('absolute inset-x-0 top-0 h-0.5 opacity-70', a.bar)} />
		</Card>
	);
}
