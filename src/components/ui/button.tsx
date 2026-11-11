import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

/**
 * Buttons are 8px radius (rounded-md) and press down like physical keys:
 * they shift one pixel and the highlight flips to an inset shadow.
 * Signal yellow is reserved for the primary action.
 */
const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-md border text-sm font-medium whitespace-nowrap select-none",
    "transition-[background-color,box-shadow,translate,color] duration-150 ease-mechanical",
    "active:translate-y-px",
    "disabled:pointer-events-none disabled:border-line disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default: [
          "border-[color-mix(in_oklab,var(--signal),black_30%)] bg-signal text-signal-ink",
          "shadow-[inset_0_1px_0_rgb(255_255_255/0.45)]",
          "hover:bg-[color-mix(in_oklab,var(--signal),white_12%)]",
          "active:shadow-[inset_0_2px_3px_rgb(27_34_32/0.3)]",
        ],
        outline: [
          "border-line bg-surface text-foreground",
          "shadow-[inset_0_1px_0_var(--edge-highlight)]",
          "hover:bg-muted",
          "active:shadow-[inset_0_2px_3px_var(--edge-shade)]",
        ],
        ghost: "border-transparent text-foreground hover:bg-muted",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-8 px-3",
        icon: "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };
