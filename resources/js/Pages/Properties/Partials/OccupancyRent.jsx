import { SectionCard } from '@/Components/DetailCards';
import RadialGauge from '@/Components/RadialGauge';
import { useCan } from '@/hooks/use-can';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { DoorOpenIcon, HouseIcon, StoreIcon } from 'lucide-react';
import SectionLink from './SectionLink';
import { Kicker, StatementLine, useDrawn } from './Statement';

/**
 * Unit states in stacking order, in the same colours for every kind of
 * unit: occupied the accent, reserved gold, vacant a light step of the
 * accent, and not in use (out of service, being repaired or inactive) grey.
 */
const STATES = [
    { key: 'occupied', swatch: 'bg-chart-1' },
    { key: 'reserved', swatch: 'bg-gold' },
    { key: 'vacant', swatch: 'bg-chart-2' },
    { key: 'notInUse', swatch: 'bg-chart-3' },
];

/**
 * One kind of unit: how many of how many are occupied, a bar of every
 * state and the counts under it in words, so nothing rests on colour.
 */
function UnitKind({ icon: Icon, label, counts, total, href }) {
    const { t, formatNumber } = useTranslation();
    const isDrawn = useDrawn();
    const shown = STATES.filter((state) => counts[state.key] > 0);

    return (
        <li className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
                {href ? (
                    <Link href={href} className="group/kind flex min-w-0 items-center gap-2 text-sm font-semibold hover:text-brand-ink">
                        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-hover/kind:text-brand-ink" />
                        <span className="truncate">{label}</span>
                    </Link>
                ) : (
                    <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                        <span className="truncate">{label}</span>
                    </span>
                )}
                <span className="shrink-0 text-sm tabular-nums">
                    {total === 0 ? (
                        <span className="text-muted-foreground">{t('propertyShow.occupancy.none')}</span>
                    ) : (
                        t('propertyShow.occupancy.occupiedOf', { occupied: formatNumber(counts.occupied), total: formatNumber(total) })
                    )}
                </span>
            </div>
            <div
                role="img"
                aria-label={shown.map((state) => `${t(`propertyShow.occupancy.states.${state.key}`)} ${formatNumber(counts[state.key])}`).join(', ') || t('propertyShow.occupancy.none')}
                className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted"
            >
                {shown.map((state) => (
                    <span
                        key={state.key}
                        className={cn('h-full transition-[width] duration-700 ease-out motion-reduce:transition-none', state.swatch)}
                        style={{ width: `${isDrawn ? (counts[state.key] / total) * 100 : 0}%` }}
                    />
                ))}
            </div>
            {shown.length > 0 && (
                <p className="text-xs text-muted-foreground">
                    {shown.map((state) => t(`propertyShow.occupancy.counts.${state.key}`, { count: counts[state.key] })).join(' · ')}
                </p>
            )}
        </li>
    );
}

/**
 * How full the property is: every unit (rooms, shops and apartments
 * together) on a ring, then each kind of unit with its bar.
 */
function Occupancy({ property }) {
    const { t, formatNumber, formatPercent } = useTranslation();
    const can = useCan();
    const rooms = property.roomOccupancy;
    const { shops, apartments } = property.occupancy;
    const filter = { properties: [property.code] };
    const kinds = [
        {
            key: 'rooms',
            icon: DoorOpenIcon,
            total: rooms.total,
            counts: { occupied: rooms.occupied, reserved: 0, vacant: rooms.available, notInUse: rooms.outOfService },
            href: can('rooms.view') ? route('rooms.index', filter) : null,
        },
        {
            key: 'shops',
            icon: StoreIcon,
            total: shops.total,
            counts: { occupied: shops.occupied, reserved: shops.reserved, vacant: shops.vacant, notInUse: shops.under_maintenance + shops.inactive },
            href: can('shops.view') ? route('shops.index', filter) : null,
        },
        {
            key: 'apartments',
            icon: HouseIcon,
            total: apartments.total,
            counts: {
                occupied: apartments.occupied,
                reserved: apartments.reserved,
                vacant: apartments.vacant,
                notInUse: apartments.under_maintenance + apartments.inactive,
            },
            href: can('apartments.view') ? route('apartments.index', filter) : null,
        },
    ];
    const units = kinds.reduce((sum, kind) => ({ occupied: sum.occupied + kind.counts.occupied, total: sum.total + kind.total }), { occupied: 0, total: 0 });
    const rate = units.total > 0 ? (units.occupied / units.total) * 100 : null;
    const rateText = rate === null ? '—' : formatPercent(rate);

    return (
        <section aria-labelledby="occupancy-heading" className="flex min-w-0 flex-col gap-5">
            <Kicker>
                <span id="occupancy-heading">{t('propertyShow.occupancy.title')}</span>
            </Kicker>
            <div className="flex items-center gap-4">
                <RadialGauge value={rate} size={92} thickness={9} label={`${t('propertyShow.occupancy.unitsRate')}: ${rateText}`}>
                    <span className="font-heading text-lg font-extrabold tracking-tight tabular-nums">{rateText}</span>
                </RadialGauge>
                <div className="flex min-w-0 flex-col gap-1">
                    <p className="font-heading text-[1.375rem] leading-tight font-bold tracking-tight tabular-nums">
                        {t('propertyShow.occupancy.unitsHeadline', { occupied: formatNumber(units.occupied), total: formatNumber(units.total) })}
                    </p>
                    <p className="text-sm text-muted-foreground">{t('propertyShow.occupancy.unitsOccupied')}</p>
                </div>
            </div>
            <ul className="flex flex-col gap-4">
                {kinds.map((kind) => (
                    <UnitKind key={kind.key} icon={kind.icon} label={t(`propertyShow.occupancy.kinds.${kind.key}`)} counts={kind.counts} total={kind.total} href={kind.href} />
                ))}
            </ul>
        </section>
    );
}

/**
 * This month's rent: what is due as the headline with how much of it came
 * in, what was received and is pending, then the standard rent, where it
 * comes from, and for a leased property the lease's rent a month and what
 * is left of the standard rent after it.
 */
function Rent({ rent, currency }) {
    const { t, locale, formatCurrency, formatPercent } = useTranslation();
    const isDrawn = useDrawn();
    const share = rent.estimated > 0 ? Math.min(100, (rent.received / rent.estimated) * 100) : null;
    const month = new Intl.DateTimeFormat(LOCALES[locale].intl, { month: 'long' }).format(new Date());
    const paidShare = rent.standard > 0 ? Math.min(100, (rent.standardPaid / rent.standard) * 100) : null;
    const left = rent.landlord === null ? null : rent.standard - rent.landlord;

    return (
        <section aria-labelledby="rent-heading" className="flex min-w-0 flex-col gap-4">
            <Kicker>
                <span id="rent-heading">{t('propertyShow.rent.title', { month })}</span>
            </Kicker>
            <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="font-heading text-[1.75rem] leading-tight font-extrabold tracking-tight break-words tabular-nums">{formatCurrency(rent.estimated, currency)}</p>
                    <p className="text-sm text-muted-foreground">{t('propertyShow.rent.estimated')}</p>
                </div>
                {share !== null && (
                    <span
                        className={cn(
                            'mt-1 inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-bold tabular-nums',
                            share >= 100 ? 'bg-success/12 text-success' : 'bg-gold/18 text-gold-ink',
                        )}
                    >
                        {t('properties.rent.share', { percent: formatPercent(share) })}
                    </span>
                )}
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-gold/25">
                <div
                    className="h-full rounded-full bg-success transition-[width] duration-1000 ease-out motion-reduce:transition-none"
                    style={{ width: `${isDrawn ? (share ?? 0) : 0}%` }}
                />
            </div>
            <dl className="flex flex-col divide-y divide-border/70">
                <StatementLine label={t('properties.columns.received')} value={formatCurrency(rent.received, currency)} swatch="bg-success" className="text-success" />
                <StatementLine
                    label={t('properties.columns.pending')}
                    value={formatCurrency(rent.pending, currency)}
                    swatch="bg-gold"
                    className={rent.pending > 0 ? 'text-gold-ink' : 'text-muted-foreground'}
                />
                <StatementLine
                    label={paidShare === null ? t('properties.columns.standard') : `${t('properties.columns.standard')} · ${t('properties.rent.paidShare', { percent: formatPercent(paidShare) })}`}
                    value={formatCurrency(rent.standard, currency)}
                    strong
                />
                <StatementLine label={t('propertyShow.rent.fromContracts')} value={formatCurrency(rent.contracts, currency)} />
                <StatementLine label={t('propertyShow.rent.fromShortTerm')} value={formatCurrency(rent.shortTerm, currency)} />
                {left !== null && (
                    <>
                        <StatementLine
                            label={rent.landlordFree ? `${t('propertyShow.rent.landlord')} · ${t('leasing.rentFree.landlordFree')}` : t('propertyShow.rent.landlord')}
                            value={formatCurrency(rent.landlord, currency)}
                            className={rent.landlordFree ? 'text-success' : undefined}
                        />
                        <StatementLine
                            label={t('propertyShow.rent.left')}
                            value={formatCurrency(left, currency)}
                            className={left >= 0 ? 'text-success' : 'text-destructive'}
                            strong
                        />
                    </>
                )}
            </dl>
        </section>
    );
}

/**
 * Who rents here: the clients as the headline, then companies and
 * individuals, the contracts, the short-term rentals and the people
 * living here (the number on each contract and rental) against the places
 * the rooms sleep.
 */
function Tenants({ tenancy }) {
    const { t, formatNumber } = useTranslation();
    const isDrawn = useDrawn();
    const filled = tenancy.places > 0 ? Math.min(100, (tenancy.people / tenancy.places) * 100) : 0;

    return (
        <section aria-labelledby="tenants-heading" className="flex min-w-0 flex-col gap-4">
            <Kicker>
                <span id="tenants-heading">{t('propertyShow.tenants.title')}</span>
            </Kicker>
            <div className="flex flex-col gap-0.5">
                <p className="font-heading text-[1.75rem] leading-tight font-extrabold tracking-tight tabular-nums">{formatNumber(tenancy.clients)}</p>
                <p className="text-sm text-muted-foreground">{t('propertyShow.tenants.clients', { count: tenancy.clients })}</p>
            </div>
            <dl className="flex flex-col divide-y divide-border/70">
                <StatementLine label={t('propertyShow.tenants.companies')} value={formatNumber(tenancy.companies)} />
                <StatementLine label={t('propertyShow.tenants.individuals')} value={formatNumber(tenancy.individuals)} />
                <StatementLine label={t('propertyShow.tenants.activeContracts')} value={formatNumber(tenancy.contracts.active)} />
                {tenancy.contracts.draft > 0 && <StatementLine label={t('propertyShow.tenants.draftContracts')} value={formatNumber(tenancy.contracts.draft)} />}
                <StatementLine label={t('propertyShow.tenants.shortTerm')} value={formatNumber(tenancy.rentals)} />
                <div className="flex flex-col gap-2 py-2.5">
                    <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-sm text-muted-foreground">{t('propertyShow.tenants.people')}</dt>
                        <dd className="shrink-0 text-sm font-semibold tabular-nums">
                            {tenancy.places > 0
                                ? t('propertyShow.tenants.stayingOf', { count: formatNumber(tenancy.people), places: formatNumber(tenancy.places) })
                                : formatNumber(tenancy.people)}
                        </dd>
                    </div>
                    {tenancy.places > 0 && (
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                            <div
                                className="h-full rounded-full bg-linear-to-r from-brand-cyan to-chart-1 transition-[width] duration-1000 ease-out motion-reduce:transition-none rtl:bg-linear-to-l"
                                style={{ width: `${isDrawn ? filled : 0}%` }}
                            />
                        </div>
                    )}
                </div>
            </dl>
        </section>
    );
}

/**
 * How full the property is, this month's rent and who rents here, side by
 * side, with a way to the room allocation.
 */
export default function OccupancyRent({ property, rent, tenancy, currency }) {
    const { t } = useTranslation();

    return (
        <SectionCard
            icon={DoorOpenIcon}
            iconTone="green"
            title={t('propertyShow.occupancy.sectionTitle')}
            description={t('propertyShow.occupancy.description')}
            action={<SectionLink href={route('properties.allocation', property.id)}>{t('properties.actions.allocation')}</SectionLink>}
        >
            <div className="grid gap-8 lg:grid-cols-3 lg:gap-0 lg:divide-x lg:divide-border/70 lg:[&>*]:px-7 lg:[&>*:first-child]:ps-0 lg:[&>*:last-child]:pe-0">
                <Occupancy property={property} />
                <Rent rent={rent} currency={currency} />
                <Tenants tenancy={tenancy} />
            </div>
        </SectionCard>
    );
}
