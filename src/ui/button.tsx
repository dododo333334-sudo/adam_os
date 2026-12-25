// Adapted from shadcn/ui new-york-v4 (MIT)
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import * as Slot from "@radix-ui/react-slot";
const cn = (value: string) => twMerge(clsx(value));
const buttonVariants = cva("btn disabled:pointer-events-none", {
  variants: {
    variant: { default: "", destructive: "danger", primary: "primary" },
    size: { default: "", icon: "aspect-square" },
  },
  defaultVariants: { variant: "default", size: "default" },
});
function Button({
  className,
  variant = "default",
  size = "default",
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
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
