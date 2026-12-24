import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
	'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-5 tracking-wide transition-colors',
	{
		variants: {
			variant: {
				default: 'border-transparent bg-primary text-primary-foreground',
				secondary: 'border-border bg-slate-100 text-slate-600',
				outline: 'border-border bg-surface text-navy',
				destructive: 'border-danger/30 bg-danger/10 text-danger-fg',
				success: 'border-success/25 bg-success/10 text-success-fg',
				warn: 'border-warning/30 bg-warning/10 text-warning-fg',
				info: 'border-info/25 bg-info/10 text-info-fg'
			}
		},
		defaultVariants: {
			variant: 'secondary'
		}
	}
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
	return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
