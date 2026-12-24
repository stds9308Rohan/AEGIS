import type { ReactNode } from 'react';

export function PageHeader({
	eyebrow,
	title,
	description,
	actions
}: {
	eyebrow?: string;
	title: string;
	description?: string;
	actions?: ReactNode;
}) {
	return (
		<div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
			<div className="min-w-0">
				{eyebrow ? (
					<div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-success-fg">
						{eyebrow}
					</div>
				) : null}
				<h1 className="text-[26px] font-semibold leading-tight tracking-tight text-navy">{title}</h1>
				{description ? (
					<p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-500">{description}</p>
				) : null}
			</div>
			{actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
		</div>
	);
}
