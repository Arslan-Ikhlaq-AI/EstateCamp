import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';

/**
 * A small heading over one group of a section.
 */
export function Kicker({ children, className }) {
    return <h3 className={cn('text-[0.6875rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase', className)}>{children}</h3>;
}

/**
 * A label and its value on one ruled line of a statement, the value at the
 * far end. Long labels and values wrap rather than being cut short.
 * `swatch` puts a colour key before the label; `strong` sets a total.
 */
export function StatementLine({ label, value, swatch, className, strong = false }) {
    return (
        <div className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className={cn('flex min-w-0 items-center gap-2 text-sm', strong ? 'font-semibold' : 'text-muted-foreground')}>
                {swatch && <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', swatch)} />}
                <span className="min-w-0">{label}</span>
            </dt>
            <dd className={cn('min-w-0 text-end text-sm break-words tabular-nums', strong ? 'font-bold' : 'font-semibold', className)}>{value ?? '—'}</dd>
        </div>
    );
}

/**
 * True once the first frame has drawn, so bars can grow in from empty.
 */
export function useDrawn() {
    const [isDrawn, setIsDrawn] = useState(false);

    useEffect(() => {
        const frame = requestAnimationFrame(() => setIsDrawn(true));

        return () => cancelAnimationFrame(frame);
    }, []);

    return isDrawn;
}
