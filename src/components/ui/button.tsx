import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

/**
 * Buttons press down (scale 0.97). The primary button is inverted: ink
 * background with background-coloured text. On hover, the outline button fills
 * with an inverted colour that sweeps in from the left.
 */
const buttonVariants = cva(
  [
    "relative isolate inline-flex shrink-0 items-center justify-center gap-2 rounded-md border text-sm font-medium whitespace-nowrap select-none",
    "transition-[scale,color,background-color,border-color,opacity] duration-150 ease-out-expo",
    "active:scale-[0.97]",
    "disabled:pointer-events-none disabled:border-line disabled:bg-raised disabled:text-dim",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default: "border-ink bg-ink text-background hover:opacity-85",
        outline: [
          "overflow-hidden border-line-strong bg-transparent text-foreground",
          "before:absolute before:inset-0 before:-z-10 before:origin-left before:scale-x-0 before:bg-ink",
          "before:transition-transform before:duration-300 before:ease-out-expo",
          "hover:border-ink hover:text-background hover:before:scale-x-100",
        ],
        ghost:
          "border-transparent text-muted-foreground hover:bg-raised hover:text-foreground",
      },
      size: {
        default: "h-11 px-5",
        sm: "h-11 px-3.5 sm:h-9",
        icon: "size-11",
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
