import * as React from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva } from "class-variance-authority";
import { cn } from "cn"

const buttonVariants = cva(
  "group/button relative [--sheen:rgb(28_181_224/0.22)] after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:bg-[linear-gradient(110deg,transparent_38%,var(--sheen)_50%,transparent_62%)] after:[background-size:250%_100%] after:[background-position:150%_0] rtl:after:[background-position:-50%_0] hover:after:[background-position:-50%_0] rtl:hover:after:[background-position:150%_0] hover:after:transition-[background-position] hover:after:duration-700 hover:after:ease-out motion-reduce:after:hidden inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-[color,background-color,border-color,box-shadow,translate] duration-150 outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [--sheen:rgb(255_255_255/0.4)] shadow-md shadow-brand-royal/20 inset-shadow-2xs inset-shadow-white/15 hover:bg-primary/92 hover:shadow-lg hover:shadow-brand-royal/30 dark:shadow-none dark:inset-shadow-white/30",
        outline:
          "border-slate-200 bg-surface text-slate-700 shadow-xs hover:border-brand-blue/30 hover:bg-blue-50 hover:text-brand-royal aria-expanded:border-brand-blue/30 aria-expanded:bg-blue-50 aria-expanded:text-brand-royal dark:border-input dark:text-foreground dark:hover:text-foreground dark:aria-expanded:text-foreground dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-blue-50 hover:text-brand-royal aria-expanded:bg-blue-50 aria-expanded:text-brand-royal dark:hover:bg-muted/50 dark:hover:text-foreground dark:aria-expanded:bg-muted dark:aria-expanded:text-foreground",
        destructive:
          "bg-destructive/10 text-destructive [--sheen:rgb(208_59_59/0.14)] hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 [--sheen:transparent] hover:underline",
        inverse:
          "bg-white text-brand-navy shadow-sm hover:bg-white/90",
        glass:
          "bg-white/10 text-white [--sheen:rgb(255_255_255/0.25)] inset-ring inset-ring-white/15 hover:bg-white/15",
        soft:
          "bg-blue-50 font-semibold text-brand-royal ring-1 ring-brand-blue/15 ring-inset [--sheen:rgb(255_255_255/0.45)] hover:bg-brand-royal hover:text-white hover:ring-brand-royal aria-expanded:bg-brand-royal aria-expanded:text-white dark:bg-brand-cyan/10 dark:text-brand-cyan dark:ring-brand-cyan/20 dark:hover:bg-brand-cyan/20 dark:hover:text-white",
        brand:
          "bg-brand-gradient font-semibold text-white [--sheen:rgb(255_255_255/0.55)] shadow-md shadow-brand-navy/20 inset-shadow-2xs inset-shadow-white/25 hover:-translate-y-px hover:shadow-lg hover:shadow-brand-cyan/30",
      },
      size: {
        default:
          "h-10 gap-2 px-4.5 has-data-[icon=inline-end]:pe-3.5 has-data-[icon=inline-start]:ps-3.5",
        xs: "h-7 gap-1 rounded-full px-2.5 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-full px-3 text-[0.875rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 gap-2 px-6 text-[0.9375rem] has-data-[icon=inline-end]:pe-5 has-data-[icon=inline-start]:ps-5",
        icon: "size-9",
        "icon-xs":
          "size-7 rounded-full in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm":
          "size-8 rounded-full in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

// Forwards its ref so Base UI triggers that render a Button can anchor to it (React 18).
const Button = React.forwardRef(function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}, ref) {
  return (
    <ButtonPrimitive
      ref={ref}
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
})

export { Button, buttonVariants }
