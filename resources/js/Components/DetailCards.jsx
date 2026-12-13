import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/**
 * Soft tints for a section's icon tile.
 */
const ICON_TONES = {
    brand: 'bg-brand-cyan/12 text-brand-ink',
    green: 'bg-success/12 text-success',
    gold: 'bg-gold/20 text-gold-ink',
    navy: 'bg-primary/10 text-primary dark:bg-primary/15 dark:text-brand-ink',
    orange: 'bg-warning/12 text-warning',
    red: 'bg-destructive/10 text-destructive',
};

/**
 * A titled card for one part of a record's page. `flush` lets a table run
 * edge to edge, straight under the header. `icon` puts the section's icon
 * on a soft tile, in the `iconTone` tint, before the title; on a card as
 * narrow as a phone its action then drops under the description.
 * `footer` sits in a bar under the content, such as a form's save button.
 */
export function SectionCard({ title, description, action, icon: Icon, iconTone = 'brand', className, contentClassName, flush = false, footer, children }) {
    return (
        <Card className={className}>
            <CardHeader className="border-b">
                {Icon ? (
                    <div className={cn('flex min-w-0 gap-3', description ? 'items-start' : 'items-center')}>
                        <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', ICON_TONES[iconTone])}>
                            <Icon className="size-[1.125rem]" />
                        </span>
                        <div className="flex min-w-0 flex-col gap-1">
                            <CardTitle>{title}</CardTitle>
                            {description && <p className="text-sm text-pretty text-muted-foreground">{description}</p>}
                        </div>
                    </div>
                ) : (
                    <>
                        <CardTitle>{title}</CardTitle>
                        {description && <CardDescription>{description}</CardDescription>}
                    </>
                )}
                {action && (
                    <CardAction
                        className={cn(
                            Icon &&
                                '@max-sm/card-header:col-start-1 @max-sm/card-header:row-span-1 @max-sm/card-header:row-start-auto @max-sm/card-header:justify-self-start @max-sm/card-header:ps-[2.375rem]',
                        )}
                    >
                        {action}
                    </CardAction>
                )}
            </CardHeader>
            <CardContent className={cn(flush && '-my-(--card-spacing) px-0', contentClassName)}>{children}</CardContent>
            {footer && <CardFooter className="flex-wrap justify-between gap-3">{footer}</CardFooter>}
        </Card>
    );
}

/**
 * Label and value pairs in a grid; a missing value shows a dash.
 * `rows` are `{ label, value }`.
 */
export function DetailList({ rows, columns = 2 }) {
    return (
        <dl className={cn('grid gap-x-6 gap-y-4', columns === 2 && 'sm:grid-cols-2', columns === 3 && 'sm:grid-cols-3')}>
            {rows.map((row) => (
                <div key={row.label} className="flex min-w-0 flex-col gap-1">
                    <dt className="text-xs text-muted-foreground">{row.label}</dt>
                    <dd className="text-sm font-medium break-words">{row.value === null || row.value === undefined || row.value === '' ? '—' : row.value}</dd>
                </div>
            ))}
        </dl>
    );
}
