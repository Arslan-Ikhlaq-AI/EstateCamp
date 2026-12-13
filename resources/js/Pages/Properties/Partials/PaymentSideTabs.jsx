import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from 'lucide-react';

/**
 * Each side's colour: money in on the royal blue, money out on the gold.
 * The side in view is filled with its colour; the other stays quiet but
 * keeps its coloured icon, so a newcomer sees there is a second side.
 */
const SIDES = {
    in: {
        icon: ArrowDownLeftIcon,
        tint: 'bg-blue-50 text-brand-blue ring-brand-blue/15 dark:bg-brand-cyan/10 dark:text-brand-cyan',
        active: 'data-active:bg-brand-royal data-active:text-white data-active:shadow-brand-royal/30 dark:data-active:bg-brand-blue',
    },
    out: {
        icon: ArrowUpRightIcon,
        tint: 'bg-amber-50 text-amber-600 ring-amber-500/20 dark:bg-amber-400/10 dark:text-amber-300',
        active: 'data-active:bg-gold data-active:text-brand-navy data-active:shadow-gold/35 dark:data-active:text-brand-navy',
    },
};

/**
 * The switch between payments in and payments out: two halves of one
 * control on a white track, each with its icon and how many items it lists.
 */
export default function PaymentSideTabs({ counts }) {
    const { t, formatNumber } = useTranslation();

    return (
        <TabsList
            aria-label={t('propertyPayments.tabs.label')}
            className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl bg-[color-mix(in_oklab,var(--foreground)_5%,var(--card))] p-1 group-data-horizontal/tabs:h-auto sm:inline-grid sm:w-fit sm:grid-cols-[repeat(2,minmax(12.5rem,auto))]"
        >
            {Object.entries(SIDES).map(([side, { icon: Icon, tint, active }]) => (
                <TabsTrigger
                    key={side}
                    value={side}
                    className={cn(
                        'group/side h-11 gap-2.5 rounded-[0.625rem] border-0 px-4 font-display text-[0.9375rem] font-bold tracking-[-0.01em] text-foreground/70 transition-[background-color,color,box-shadow] not-data-active:hover:bg-card not-data-active:hover:text-foreground',
                        'data-active:shadow-md group-data-[variant=default]/tabs-list:data-active:shadow-md',
                        active,
                    )}
                >
                    <span
                        aria-hidden="true"
                        className={cn('flex size-7 shrink-0 items-center justify-center rounded-full ring-1 group-data-active/side:bg-white/25 group-data-active/side:text-current group-data-active/side:ring-white/30', tint)}
                    >
                        <Icon className="size-4" strokeWidth={2.5} />
                    </span>
                    {t(`propertyPayments.tabs.${side}`)}
                    <span className="ms-auto rounded-full bg-foreground/[0.07] px-2 text-xs leading-6 font-bold text-muted-foreground tabular-nums group-data-active/side:bg-white/25 group-data-active/side:text-current">
                        {formatNumber(counts[side])}
                    </span>
                </TabsTrigger>
            ))}
        </TabsList>
    );
}
