import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from 'lucide-react';

/**
 * Each side's colour: money in on the brand blue, money out on amber.
 * The side in view rises as a white pill with its icon tile filled in its
 * colour and its count tinted; the other side stays quiet on the track
 * with a soft tinted icon, so a newcomer sees there is a second side.
 */
const SIDES = {
    in: {
        icon: ArrowDownLeftIcon,
        tile: 'bg-blue-50 text-brand-blue ring-1 ring-brand-blue/15 group-data-active/side:bg-brand-gradient group-data-active/side:text-white group-data-active/side:shadow-md group-data-active/side:shadow-brand-royal/30 group-data-active/side:ring-0 dark:bg-brand-cyan/10 dark:text-brand-cyan',
        count: 'group-data-active/side:bg-blue-50 group-data-active/side:text-brand-royal dark:group-data-active/side:bg-brand-cyan/15 dark:group-data-active/side:text-brand-cyan',
        ring: 'group-data-[variant=default]/tabs-list:data-active:ring-brand-blue/20',
    },
    out: {
        icon: ArrowUpRightIcon,
        tile: 'bg-amber-50 text-amber-600 ring-1 ring-amber-500/20 group-data-active/side:bg-linear-to-br group-data-active/side:from-amber-400 group-data-active/side:to-amber-500 group-data-active/side:text-white group-data-active/side:shadow-md group-data-active/side:shadow-amber-500/30 group-data-active/side:ring-0 dark:bg-amber-400/10 dark:text-amber-300',
        count: 'group-data-active/side:bg-amber-50 group-data-active/side:text-amber-700 dark:group-data-active/side:bg-amber-400/15 dark:group-data-active/side:text-amber-200',
        ring: 'group-data-[variant=default]/tabs-list:data-active:ring-amber-500/25',
    },
};

/**
 * The switch between payments in and payments out: one segmented control,
 * each side with its icon, its name, a line on what it holds and how many
 * items it lists.
 */
export default function PaymentSideTabs({ counts }) {
    const { t, formatNumber } = useTranslation();

    return (
        <TabsList
            aria-label={t('propertyPayments.tabs.label')}
            className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200/60 ring-inset group-data-horizontal/tabs:h-auto sm:inline-grid sm:w-fit sm:grid-cols-[repeat(2,minmax(15rem,auto))] dark:bg-white/5 dark:ring-white/10"
        >
            {Object.entries(SIDES).map(([side, { icon: Icon, tile, count, ring }]) => (
                <TabsTrigger
                    key={side}
                    value={side}
                    className={cn(
                        'group/side h-12 justify-start gap-3 rounded-[0.625rem] border-0 px-2.5 text-start text-slate-500 transition-[background-color,color,box-shadow] not-data-active:hover:bg-white/70 not-data-active:hover:text-slate-700 dark:text-muted-foreground dark:not-data-active:hover:bg-white/5',
                        'group-data-[variant=default]/tabs-list:data-active:bg-card group-data-[variant=default]/tabs-list:data-active:text-heading group-data-[variant=default]/tabs-list:data-active:shadow-[0_1px_2px_rgb(15_23_42/0.06),0_6px_16px_-6px_rgb(15_23_42/0.18)] group-data-[variant=default]/tabs-list:data-active:shadow-slate-900/10 group-data-[variant=default]/tabs-list:data-active:ring-1 dark:group-data-[variant=default]/tabs-list:data-active:bg-card dark:group-data-[variant=default]/tabs-list:data-active:text-foreground',
                        ring,
                    )}
                >
                    <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors', tile)}>
                        <Icon className="size-[1.125rem]" strokeWidth={2.5} />
                    </span>
                    <span className="flex min-w-0 flex-col">
                        <span className="truncate font-display text-[0.9375rem] leading-5 font-bold tracking-[-0.01em]">{t(`propertyPayments.tabs.${side}`)}</span>
                        <span className="hidden truncate text-xs leading-4 font-medium text-slate-400 sm:block dark:text-muted-foreground/80">
                            {t(`propertyPayments.tabs.${side}Hint`)}
                        </span>
                    </span>
                    <span
                        className={cn(
                            'ms-auto min-w-7 rounded-full bg-slate-200/70 px-2 text-center text-xs leading-6 font-bold text-slate-500 tabular-nums dark:bg-white/10',
                            count,
                        )}
                    >
                        {formatNumber(counts[side])}
                    </span>
                </TabsTrigger>
            ))}
        </TabsList>
    );
}
