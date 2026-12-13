import * as React from "react"
import { cn } from "cn"

function Table({
  className,
  ...props
}) {
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-[0.875rem] [&_.text-sm]:text-[0.875rem]", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({
  className,
  ...props
}) {
  return (
    <thead
      data-slot="table-header"
      className={cn("bg-[color-mix(in_oklab,var(--color-brand-blue)_4%,var(--card))] [&_tr]:border-b [&_tr]:border-slate-200/80 [&_tr]:hover:bg-transparent dark:[&_tr]:border-border", className)}
      {...props}
    />
  )
}

function TableBody({
  className,
  ...props
}) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({
  className,
  ...props
}) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-slate-50/70 font-semibold text-heading dark:bg-muted/40 dark:text-foreground [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({
  className,
  ...props
}) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b border-slate-100 transition-colors hover:bg-[color-mix(in_oklab,var(--color-brand-blue)_4%,var(--card))] has-aria-expanded:bg-[color-mix(in_oklab,var(--color-brand-blue)_4%,var(--card))] data-[state=selected]:bg-blue-50/70 dark:border-border",
        className
      )}
      {...props}
    />
  )
}

function TableHead({
  className,
  ...props
}) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-11 px-2.5 text-start align-middle text-[0.75rem] font-bold tracking-[0.1em] whitespace-nowrap text-slate-500 uppercase [&_button]:text-[0.75rem] [&_button]:font-bold [&_button]:tracking-[0.1em] [&_button]:uppercase dark:text-muted-foreground [&:has([role=checkbox])]:pe-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({
  className,
  ...props
}) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "px-2.5 py-2.5 align-middle whitespace-nowrap [&:has([role=checkbox])]:pe-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
