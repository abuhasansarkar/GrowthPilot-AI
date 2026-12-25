import type { ComponentProps } from "react";
import { cva } from "class-variance-authority";
import { cn } from "../lib/utils";
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold disabled:opacity-60 cursor-pointer transition-colors",
  {
    variants: {
      variant: {
        default: "bg-primary text-white hover:bg-teal-900 px-4 h-10",
        outline: "border border-border hover:bg-muted h-10 px-3 bg-white",
      },
    },
    defaultVariants: { variant: "default" },
  },
);
export function Button({
  className,
  variant,
  ...props
}: ComponentProps<"button"> & { variant?: "default" | "outline" }) {
  return (
    <button
      data-slot="button"
      className={cn(buttonVariants({ variant }), className)}
      {...props}
    />
  );
}
