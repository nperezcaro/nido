// shadcn Button with the design system's variants and sizes (Design System › Button). Under data-density="touch"
// every size becomes 44px with 16px text (see globals.css).
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, JSX } from "react";
import { cn } from "../../lib/cn.ts";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-ui font-semibold transition-colors duration-(--duration-fast) focus-visible:outline-none focus-visible:shadow-(--focus-ring) disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-(--icon-sm) [&_svg]:shrink-0 [&_svg]:stroke-[1.75]",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover",
        secondary: "bg-secondary text-secondary-foreground hover:bg-accent",
        outline: "border border-input bg-card shadow-xs hover:bg-accent",
        ghost: "hover:bg-accent",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive-hover",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-(--control-sm) px-2.5",
        default: "h-(--control-md) px-3",
        lg: "h-(--control-lg) px-4",
        icon: "size-(--control-md)",
        "icon-sm": "size-(--control-sm)",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps): JSX.Element {
  return (
    <button type="button" data-ui="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}
