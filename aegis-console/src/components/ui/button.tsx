import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
	'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
	{
		variants: {
			variant: {
				default: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary-hover',
				destructive: 'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive-hover',
				outline: 'border border-border bg-surface text-navy shadow-sm hover:bg-slate-50 hover:text-navy',
				secondary: 'bg-slate-100 text-navy hover:bg-slate-200',
				ghost: 'text-slate-600 hover:bg-slate-100 hover:text-navy',
				link: 'text-info-fg underline-offset-4 hover:underline',
				amber: 'bg-warning text-warning-contrast shadow-sm hover:bg-warning/90',
				blue: 'bg-info-strong text-on-accent shadow-sm hover:bg-info-strong-hover'
			},
			size: {
				default: 'h-9 px-4 py-2',
				sm: 'h-8 rounded-md px-3 text-xs',
				lg: 'h-10 rounded-lg px-5 text-sm',
				icon: 'h-9 w-9',
				'icon-sm': 'h-8 w-8'
			}
		},
		defaultVariants: {
			variant: 'default',
			size: 'default'
		}
	}
);

export interface ButtonProps
	extends React.ButtonHTMLAttributes<HTMLButtonElement>,
		VariantProps<typeof buttonVariants> {
	asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
	({ className, variant, size, asChild = false, ...props }, ref) => {
		const Comp = asChild ? Slot : 'button';
		return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
	}
);
Button.displayName = 'Button';

export { Button, buttonVariants };
