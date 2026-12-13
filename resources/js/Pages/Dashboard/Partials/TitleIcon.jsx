import { cn } from '@/lib/utils';

/** Soft tinted tiles, as on the figure cards above. */
const TONES = {
    royal: 'bg-blue-50 text-brand-royal ring-brand-blue/15 dark:bg-brand-cyan/10 dark:text-brand-cyan dark:ring-brand-cyan/20',
    amber: 'bg-amber-50 text-amber-600 ring-amber-500/20 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/20',
    emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-500/20 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/20',
    orange: 'bg-orange-50 text-orange-600 ring-orange-500/20 dark:bg-orange-400/10 dark:text-orange-300 dark:ring-orange-400/20',
};

/**
 * The small icon tile before a dashboard card's title.
 */
export default function TitleIcon({ icon: Icon, tone = 'royal' }) {
    return (
        <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl ring-1', TONES[tone])}>
            <Icon className="size-[1.125rem]" />
        </span>
    );
}
