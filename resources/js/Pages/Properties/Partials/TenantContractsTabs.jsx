import { Button } from '@/components/ui/button';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ArrowRightIcon, ChartPieIcon, FileSignatureIcon, KeyRoundIcon, LayersIcon } from 'lucide-react';

/**
 * Each part of the page with its icon and the colour of that icon: client
 * contracts on the brand cyan, short-term contracts on the gold.
 */
export const PARTS = {
    all: { icon: LayersIcon, ink: 'text-foreground/70' },
    contracts: { icon: FileSignatureIcon, ink: 'text-brand-ink' },
    short: { icon: KeyRoundIcon, ink: 'text-gold-ink' },
    summary: { icon: ChartPieIcon, ink: 'text-foreground/70' },
};

/**
 * The switch between the page's parts as one slim bar: each part with its
 * icon, its name and, for the lists, how many it lists. `counts` names the
 * parts to offer; a count of null shows none.
 */
export default function TenantContractsTabs({ counts }) {
    const { t, formatNumber } = useTranslation();

    return (
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <TabsList
                aria-label={t('propertyTenantContracts.tabs.label')}
                className="h-auto gap-1 rounded-xl bg-muted p-1 ring-1 ring-foreground/[0.06] ring-inset group-data-horizontal/tabs:h-auto"
            >
                {Object.entries(PARTS)
                    .filter(([part]) => part in counts)
                    .map(([part, { icon: Icon, ink }]) => (
                        <TabsTrigger
                            key={part}
                            value={part}
                            className="group/part h-8 flex-none gap-2 rounded-lg px-3 text-[0.8125rem] font-medium data-active:font-semibold data-active:text-foreground"
                        >
                            <Icon aria-hidden="true" className={cn('size-4', ink)} />
                            {t(`propertyTenantContracts.tabs.${part}`)}
                            {counts[part] !== null && (
                                <span className="rounded-full bg-foreground/[0.07] px-1.5 text-[0.6875rem] leading-[1.125rem] font-semibold text-muted-foreground tabular-nums group-data-active/part:bg-primary/10 group-data-active/part:text-primary dark:group-data-active/part:text-brand-cyan">
                                    {formatNumber(counts[part])}
                                </span>
                            )}
                        </TabsTrigger>
                    ))}
            </TabsList>
        </div>
    );
}

/**
 * The heading of a part where every part shows at once: its icon, name
 * and count, a line on what it holds, and a way to show only that part.
 */
export function PartHeading({ id, part, count = null, description, onShowOnly }) {
    const { t, formatNumber } = useTranslation();
    const { icon: Icon, ink } = PARTS[part];

    return (
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b pb-3">
            <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg bg-current/10', ink)}>
                    <Icon className="size-4" />
                </span>
                <div className="flex min-w-0 flex-col">
                    <h2 id={id} className="flex items-center gap-2 font-heading text-base font-bold">
                        {t(`propertyTenantContracts.tabs.${part}`)}
                        {count !== null && <span className="text-sm font-medium text-muted-foreground tabular-nums">{formatNumber(count)}</span>}
                    </h2>
                    {description && <p className="truncate text-xs text-muted-foreground">{description}</p>}
                </div>
            </div>
            {onShowOnly && (
                <Button variant="ghost" size="sm" onClick={onShowOnly} className="text-brand-ink">
                    {t('propertyTenantContracts.tabs.showOnly')}
                    <ArrowRightIcon data-icon="inline-end" className="rtl:rotate-180" />
                </Button>
            )}
        </div>
    );
}
