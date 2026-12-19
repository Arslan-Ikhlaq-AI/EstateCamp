import { ToneBadge } from '@/Components/LeasingBadges';
import { Amount, useAmountFormat } from '@/Components/ReportLayout';
import { useLeasingFormat } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { Link } from '@inertiajs/react';
import { ArrowDownLeftIcon, ArrowUpRightIcon, BadgePercentIcon, CoinsIcon, FileSignatureIcon, KeyRoundIcon, LandmarkIcon, PercentIcon } from 'lucide-react';

/**
 * Each kind of record VAT comes from: its icon and the page that has it.
 */
export const VAT_KINDS = {
    contract: { icon: FileSignatureIcon, href: (id) => route('contracts.show', id) },
    room_rental: { icon: KeyRoundIcon, href: (id) => route('rentals.show', id) },
    property_income: { icon: CoinsIcon, href: (id) => route('property-incomes.edit', id) },
    extra_income: { icon: BadgePercentIcon, href: (id) => route('extra-incomes.edit', id) },
    commission: { icon: PercentIcon, href: () => route('commissions.index') },
    head_lease: { icon: LandmarkIcon, href: (id) => route('head-leases.show', id) },
};

export const DIRECTION_ICONS = { in: ArrowDownLeftIcon, out: ArrowUpRightIcon };

/** What a year's or payment's VAT is for: its contract year, or just the day of a single payment. */
export function useVatPeriod() {
    const { t, formatDate } = useTranslation();
    const { period } = useLeasingFormat();

    return (entry) => (entry.isYearly ? `${t('vat.year', { year: entry.year })} · ${period(entry.start, entry.end)}` : formatDate(entry.start));
}

/**
 * The columns the VAT list and the VAT report show for each record.
 */
export function useVatColumns() {
    const { t, formatDate } = useTranslation();
    const { period } = useLeasingFormat();
    const amount = useAmountFormat();

    return [
        {
            id: 'party',
            header: t('vat.columns.party'),
            cell: (entry) => (
                <div className="flex max-w-60 flex-col">
                    <span dir="auto" className="truncate font-medium">
                        {entry.party ?? '—'}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                        {t(`vat.kinds.${entry.kind}`)}
                        {entry.number && (
                            <>
                                {' · '}
                                <Link href={VAT_KINDS[entry.kind].href(entry.sourceId)} className="underline-offset-4 hover:text-brand-ink hover:underline">
                                    <bdi>{entry.number}</bdi>
                                </Link>
                            </>
                        )}
                    </span>
                    {/* On a phone the other columns are off to the side, so the VAT and when it came show here too. */}
                    <span className="text-xs tabular-nums md:hidden print:hidden">
                        <span className={entry.direction === 'in' ? 'font-semibold text-success' : 'font-semibold text-warning'}>{amount(entry.amount)}</span>
                        {' · '}
                        {entry.settledOn ? formatDate(entry.settledOn) : t(`vat.notYet.${entry.direction}`)}
                    </span>
                </div>
            ),
        },
        {
            id: 'direction',
            header: t('vat.columns.direction'),
            cell: (entry) => (
                <ToneBadge tone={entry.direction === 'in' ? 'success' : 'warning'} icon={DIRECTION_ICONS[entry.direction]}>
                    {t(`vat.directions.${entry.direction}`)}
                </ToneBadge>
            ),
        },
        {
            id: 'property',
            header: t('vat.columns.property'),
            cell: (entry) => (
                <span dir="auto" className="block max-w-44 truncate">
                    {entry.property?.name ?? '—'}
                </span>
            ),
        },
        {
            id: 'period',
            header: t('vat.columns.period'),
            cell: (entry) =>
                entry.isYearly ? (
                    <div className="flex flex-col whitespace-nowrap">
                        <span>{t('vat.year', { year: entry.year })}</span>
                        <span className="text-xs text-muted-foreground">{period(entry.start, entry.end)}</span>
                    </div>
                ) : (
                    <span className="whitespace-nowrap">{formatDate(entry.start)}</span>
                ),
        },
        { id: 'base', header: t('vat.columns.base'), align: 'end', cell: (entry) => <Amount value={entry.base} /> },
        {
            id: 'amount',
            header: t('vat.columns.amount'),
            align: 'end',
            cell: (entry) => (
                <div className="flex flex-col items-end">
                    <Amount value={entry.amount} className="font-semibold" />
                    {entry.rate !== null && <span className="text-xs text-muted-foreground tabular-nums">{entry.rate}%</span>}
                </div>
            ),
        },
        {
            id: 'settledOn',
            header: t('vat.columns.settledOn'),
            cell: (entry) => (
                <span className={entry.settledOn ? 'whitespace-nowrap' : 'whitespace-nowrap text-muted-foreground'}>{entry.settledOn ? formatDate(entry.settledOn) : t(`vat.notYet.${entry.direction}`)}</span>
            ),
        },
    ];
}
