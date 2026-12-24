import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function EmptyState({
	icon,
	title,
	description,
	actions,
	className
}: {
	icon?: ReactNode;
	title: string;
	description?: string;
	actions?: ReactNode;
	className?: string;
}) {
	return (
		<div
			className={cn(
				'flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-surface/70 px-6 py-12 text-center',
				className
			)}
		>
			{icon ? (
				<div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400 [&_svg]:h-5 [&_svg]:w-5">
					{icon}
				</div>
			) : null}
			<h3 className="text-base font-semibold text-navy">{title}</h3>
			{description ? <p className="mt-1.5 max-w-md text-sm leading-relaxed text-slate-500">{description}</p> : null}
			{actions ? <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{actions}</div> : null}
		</div>
	);
}
