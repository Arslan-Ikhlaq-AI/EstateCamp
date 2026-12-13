import * as React from "react"
import { cn } from "cn"

function Textarea({
  className,
  ...props
}) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgb(11_26_92/0.05)] dark:border-input dark:shadow-none px-3 py-2 text-base transition-[color,border-color,box-shadow] outline-none hover:border-brand-blue/35 placeholder:text-slate-400 focus-visible:border-brand-blue focus-visible:ring-3 focus-visible:ring-brand-blue/15 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
