import type { ComponentProps } from "react";
import { cva } from "class-variance-authority";
import { cn } from "../lib/utils";
const buttonVariants = cva(
  "inline-flex max-w-full items-center justify-center gap-2 rounded-[10px] border text-sm font-semibold leading-tight disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer transition-colors [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border-primary bg-primary text-white hover:border-[#084e46] hover:bg-[#084e46]",
        outline: "border-border bg-white hover:bg-muted",
        ghost: "border-transparent hover:bg-muted",
        danger: "border-[#eec7bc] bg-white text-[#8c2911] hover:bg-[#fde4dd]",
      },
      size: {
        default: "min-h-10 px-4 py-2",
        sm: "min-h-9 px-3 py-1.5 text-[13.5px]",
        icon: "size-10 p-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({
  className,
  variant,
  size,
  ...props
}: ComponentProps<"button"> & {
  variant?: "default" | "outline" | "ghost" | "danger";
  size?: "default" | "sm" | "icon";
}) {
  return (
    <button
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
