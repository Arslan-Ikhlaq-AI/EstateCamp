import { Alert, AlertDescription } from '@/components/ui/alert';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { usePage } from '@inertiajs/react';
import { BedDoubleIcon, CircleAlertIcon, UsersRoundIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';

const KINDS = {
    units: { icon: BedDoubleIcon, errorKey: 'unit_limit' },
    users: { icon: UsersRoundIcon, errorKey: 'user_limit' },
};

/** The share of the plan from which it is worth warning that little is left. */
const NEARLY_FULL = 0.9;

/**
 * How much of the company's plan is used: its rooms, shops and apartments
 * (`units`) or its `users`, `allowance` being null when there is no limit.
 * When the last save went past the plan it says so instead, and comes into
 * view, since the button pressed may be far down the page.
 */
export default function PlanAllowance({ kind, allowance = null }) {
    const { t, formatNumber } = useTranslation();
    const { errors } = usePage().props;
    const ref = useRef(null);
    const { icon: Icon, errorKey } = KINDS[kind];
    const error = errors[errorKey];

    useEffect(() => {
        if (error) {
            ref.current?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        }
    }, [errors]);

    if (!allowance && !error) {
        return null;
    }

    const share = allowance ? Math.min(1, allowance.used / allowance.limit) : 1;
    const isFull = share === 1;

    return (
        <div ref={ref} className="flex scroll-mt-28 flex-col gap-3">
            {error && (
                <Alert variant="destructive" role="alert" className="motion-safe:animate-enter">
                    <CircleAlertIcon />
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}
            {allowance && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                    <span className="flex items-center gap-2 text-muted-foreground">
                        <Icon className="size-4" aria-hidden="true" />
                        <span>
                            {t(`permissions.allowance.${kind}`, { used: formatNumber(allowance.used), limit: formatNumber(allowance.limit) })}
                            {isFull && <span className="font-semibold text-destructive"> {t('permissions.allowance.full')}</span>}
                        </span>
                    </span>
                    <span aria-hidden="true" className="h-1.5 w-40 overflow-hidden rounded-full bg-muted">
                        <span className={cn('block h-full rounded-full', isFull ? 'bg-destructive' : share >= NEARLY_FULL ? 'bg-gold' : 'bg-primary')} style={{ width: `${share * 100}%` }} />
                    </span>
                </div>
            )}
        </div>
    );
}
