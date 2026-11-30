import RoomBar, { ROOM_SEGMENTS } from '@/Components/RoomBar';
import PropertyCover from '@/Components/PropertyCover';
import RadialGauge from '@/Components/RadialGauge';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ArrowUpRightIcon, DoorOpenIcon, HouseIcon, MapPinIcon, ShieldCheckIcon, StoreIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ComplianceBadge } from './PropertyBadges';
import PropertyActions from './PropertyActions';
import PropertyQuickLinks from './PropertyQuickLinks';

/**
 * One line of the rent statement: a label, with a colour key when given,
 * and its amount at the far end, so long amounts always have the room.
 */
function RentLine({ label, value, swatch, className }) {
    return (
        <div className="flex items-baseline justify-between gap-3">
            <dt className="flex min-w-0 items-center gap-2 text-[0.8125rem] text-muted-foreground">
                {swatch && <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', swatch)} />}
                <span className="truncate">{label}</span>
            </dt>
            <dd className={cn('shrink-0 text-[0.8125rem] font-semibold tabular-nums', className)}>{value}</dd>
        </div>
    );
}

/**
 * A property's rent for this month as a small statement: how much of the
 * estimated rent was received as a bar, then the estimated, received and
 * pending amounts one under the other.
 */
export function RentFigures({ rent, currency, className }) {
    const { t, formatCurrency, formatPercent } = useTranslation();
    const share = rent.expected > 0 ? Math.min(100, (rent.received / rent.expected) * 100) : null;

    return (
        <div className={cn('flex flex-col gap-2 rounded-xl bg-muted/50 px-3 py-2.5', className)}>
            <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t('properties.rent.title')}</span>
                {share !== null && (
                    <span className="text-xs font-semibold text-success tabular-nums">{t('properties.rent.share', { percent: formatPercent(share) })}</span>
                )}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-gold/25">
                {share > 0 && <div className="h-full rounded-full bg-success" style={{ width: `${share}%` }} />}
            </div>
            <dl className="flex flex-col gap-1">
                <RentLine label={t('properties.columns.expected')} value={formatCurrency(rent.expected, currency)} className="font-bold text-foreground" />
                <RentLine label={t('properties.columns.received')} value={formatCurrency(rent.received, currency)} swatch="bg-success" className="text-success" />
                <RentLine
                    label={t('properties.columns.pending')}
                    value={formatCurrency(rent.pending, currency)}
                    swatch="bg-gold"
                    className={rent.pending > 0 ? 'text-gold-ink' : 'text-muted-foreground'}
                />
            </dl>
        </div>
    );
}

/**
 * The property's status as a small frosted pill for the cover picture.
 */
function CoverStatus({ status }) {
    const { t } = useTranslation();
    const tones = {
        active: { dot: 'bg-emerald-400', label: t('status.active') },
        under_maintenance: { dot: 'bg-amber-400', label: t('properties.status.under_maintenance') },
        inactive: { dot: 'bg-slate-300', label: t('status.inactive') },
    };
    const tone = tones[status] ?? tones.active;

    return (
        <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-black/35 px-2.5 text-[0.75rem] font-semibold text-white ring-1 ring-white/20 backdrop-blur-md">
            <span aria-hidden="true" className="relative flex size-1.5">
                {status === 'active' && <span className="absolute inset-0 rounded-full bg-emerald-400 motion-safe:animate-ping-soft" />}
                <span className={cn('relative size-1.5 rounded-full', tone.dot)} />
            </span>
            {tone.label}
        </span>
    );
}

/**
 * The kinds of unit a property can have, with the menu's icon for each.
 */
const UNIT_TYPES = [
    { key: 'rooms', icon: DoorOpenIcon, tone: 'text-brand-ink' },
    { key: 'shops', icon: StoreIcon, tone: 'text-gold-ink' },
    { key: 'apartments', icon: HouseIcon, tone: 'text-primary dark:text-foreground' },
];

/**
 * Occupied, vacant and out-of-service unit counts under the occupancy bar.
 */
function OccupancyCounts({ units }) {
    const { t, formatNumber } = useTranslation();

    return (
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {ROOM_SEGMENTS.filter(({ key }) => key !== 'outOfService' || units[key] > 0).map(({ key, swatch }) => (
                <li key={key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span aria-hidden="true" className={cn('size-2 rounded-[3px]', swatch)} />
                    {t(`dashboard.roomStates.${key}`)}
                    <span className="font-semibold text-foreground tabular-nums">{formatNumber(units[key])}</span>
                </li>
            ))}
        </ul>
    );
}

/**
 * How many rooms, shops and apartments the property has, side by side,
 * each with its icon. A kind the property has none of is greyed out.
 */
function UnitTypeCounts({ counts }) {
    const { t, formatNumber } = useTranslation();

    return (
        <dl className="grid grid-cols-3 gap-2">
            {UNIT_TYPES.map(({ key, icon: Icon, tone }) => (
                <div
                    key={key}
                    className={cn('flex min-w-0 flex-col-reverse gap-0.5 rounded-lg bg-muted/50 px-2.5 py-2 ring-1 ring-border/60', counts[key] === 0 && 'opacity-55')}
                >
                    <dt className="truncate text-[0.6875rem] font-medium text-muted-foreground">{t(`properties.occupancy.types.${key}`)}</dt>
                    <dd className="flex items-center gap-1.5">
                        <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', counts[key] === 0 ? 'text-muted-foreground' : tone)} />
                        <span className="text-[0.9375rem] leading-tight font-bold tabular-nums">{formatNumber(counts[key])}</span>
                    </dd>
                </div>
            ))}
        </dl>
    );
}

/**
 * This month's rent on a grid card: the estimated amount as the headline,
 * a bar of how much of it came in, then received and pending side by side.
 * Amounts wrap instead of being cut short.
 */
function RentPanel({ rent, currency }) {
    const { t, formatCurrency, formatPercent } = useTranslation();
    const share = rent.expected > 0 ? Math.min(100, (rent.received / rent.expected) * 100) : null;
    const [isDrawn, setIsDrawn] = useState(false);

    useEffect(() => {
        const frame = requestAnimationFrame(() => setIsDrawn(true));

        return () => cancelAnimationFrame(frame);
    }, []);

    return (
        <section className="flex flex-col gap-3 rounded-xl border border-border/80 bg-linear-to-b from-muted/70 to-muted/20 p-3.5">
            <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[0.6875rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{t('properties.rent.title')}</span>
                    <span className="font-heading text-[1.375rem] leading-tight font-extrabold tracking-tight break-words tabular-nums">
                        {formatCurrency(rent.expected, currency)}
                    </span>
                    <span className="text-xs text-muted-foreground">{t('properties.columns.expected')}</span>
                </div>
                {share !== null && (
                    <span
                        className={cn(
                            'mt-0.5 inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-bold tabular-nums',
                            share >= 100 ? 'bg-success/12 text-success' : 'bg-gold/18 text-gold-ink',
                        )}
                    >
                        {t('properties.rent.share', { percent: formatPercent(share) })}
                    </span>
                )}
            </div>

            <div className="h-2 overflow-hidden rounded-full bg-gold/25">
                <div
                    className="h-full rounded-full bg-linear-to-r from-emerald-500 to-success transition-[width] duration-1000 ease-out motion-reduce:transition-none rtl:bg-linear-to-l"
                    style={{ width: `${isDrawn ? (share ?? 0) : 0}%` }}
                />
            </div>

            <dl className="grid grid-cols-2 gap-2">
                <div className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-card px-3 py-2 ring-1 ring-border/70">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span aria-hidden="true" className="size-2 rounded-full bg-success" />
                        {t('properties.columns.received')}
                    </dt>
                    <dd className="text-[0.875rem] font-bold break-words text-success tabular-nums">{formatCurrency(rent.received, currency)}</dd>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-card px-3 py-2 ring-1 ring-border/70">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span aria-hidden="true" className="size-2 rounded-full bg-gold" />
                        {t('properties.columns.pending')}
                    </dt>
                    <dd className={cn('text-[0.875rem] font-bold break-words tabular-nums', rent.pending > 0 ? 'text-gold-ink' : 'text-muted-foreground')}>
                        {formatCurrency(rent.pending, currency)}
                    </dd>
                </div>
            </dl>
        </section>
    );
}

function PropertyGridCard({ property, currency, index }) {
    const { t, tOr, formatPercent } = useTranslation();
    const occupancy = property.unitOccupancy;
    const rate = occupancy.occupancyRate === null ? '—' : formatPercent(occupancy.occupancyRate);
    const location = [property.area, property.city].filter(Boolean).join(', ');
    // A property no longer in use (its lease ended) is greyed out until pointed at.
    const fade = property.status === 'inactive' && 'opacity-65 transition-opacity duration-300 group-hover/property:opacity-100';

    return (
        <article
            style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
            className={cn(
                'group/property relative flex flex-col overflow-hidden rounded-2xl bg-card shadow-(--card-shadow) ring-1 ring-foreground/[0.07] transition-[box-shadow,translate] duration-300 ease-out hover:-translate-y-1 hover:shadow-(--overlay-shadow) hover:ring-brand-cyan/30 motion-safe:animate-enter motion-reduce:hover:translate-y-0',
                property.status === 'inactive' && 'grayscale',
            )}
        >
            {/* The cover with the name on it; the stretched name link opens the property from anywhere on the picture. */}
            <div className={cn('relative aspect-[16/9] overflow-hidden bg-brand-navy', fade)}>
                <PropertyCover
                    src={property.coverImageUrl}
                    fallbackClassName="from-brand-navy via-chart-4 to-chart-1 text-white/35 [&_svg]:-translate-y-6"
                    className="transition-transform duration-700 ease-out group-hover/property:scale-[1.06] motion-reduce:transform-none"
                />
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-t from-[#020626]/85 via-[#020626]/25 via-45% to-transparent" />
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-linear-to-b from-black/30 to-transparent" />

                <div className="absolute inset-x-3.5 top-3.5 flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        {property.type && (
                            <span className="inline-flex h-6 items-center truncate rounded-full bg-white/90 px-2.5 text-[0.75rem] font-semibold text-brand-navy shadow-sm">
                                {tOr(`propertyTypes.${property.typeSlug}`, property.type)}
                            </span>
                        )}
                        <CoverStatus status={property.status} />
                    </div>
                    <div className="relative z-10">
                        <PropertyActions property={property} onImage />
                    </div>
                </div>

                <header className="absolute inset-0 flex items-end justify-between gap-3 p-4 sm:px-5">
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <span className="w-fit rounded-md bg-white/15 px-1.5 py-px font-mono text-[0.6875rem] font-semibold tracking-tight text-white ring-1 ring-white/20 backdrop-blur-md">
                            {property.code}
                        </span>
                        <h3 dir="auto" className="truncate font-heading text-[1.25rem] leading-tight font-bold text-white drop-shadow-sm" title={property.name}>
                            <Link href={route('properties.show', property.id)} className="outline-none after:absolute after:inset-0 focus-visible:underline">
                                {property.name}
                            </Link>
                        </h3>
                        <p className="flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-white/80">
                            <MapPinIcon aria-hidden="true" className="size-3.5 shrink-0 text-gold" />
                            <span dir="auto" className="truncate" title={property.address ?? undefined}>
                                {location || '—'}
                            </span>
                        </p>
                    </div>
                    <span
                        aria-hidden="true"
                        className="flex size-9 shrink-0 translate-y-1 items-center justify-center rounded-full bg-white text-brand-navy opacity-0 shadow-lg transition-[opacity,translate] duration-300 group-hover/property:translate-y-0 group-hover/property:opacity-100 rtl:-scale-x-100"
                    >
                        <ArrowUpRightIcon className="size-[1.125rem]" />
                    </span>
                </header>
            </div>

            <div className={cn('flex flex-1 flex-col gap-4 p-4 sm:p-5', fade)}>
                <div className="flex items-center gap-4">
                    <RadialGauge value={occupancy.occupancyRate} size={68} thickness={7} label={`${t('properties.columns.occupancy')}: ${rate}`}>
                        <span className="text-[0.875rem] font-extrabold tracking-tight tabular-nums">{rate}</span>
                    </RadialGauge>
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[0.6875rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{t('properties.columns.occupancy')}</span>
                            <span className="text-xs font-bold whitespace-nowrap tabular-nums">
                                {occupancy.total === 0
                                    ? t('properties.occupancy.noUnits')
                                    : t('properties.occupancy.units', { occupied: occupancy.occupied, total: occupancy.total })}
                            </span>
                        </div>
                        <RoomBar rooms={occupancy} />
                        {occupancy.total > 0 && <OccupancyCounts units={occupancy} />}
                    </div>
                </div>

                <UnitTypeCounts counts={property.unitCounts} />

                <RentPanel rent={property.rentThisMonth} currency={currency} />

                <div className="mt-auto flex min-h-9 items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-[0.8125rem] font-medium text-muted-foreground">
                        <ShieldCheckIcon aria-hidden="true" className="size-4 text-brand-ink" />
                        {t('properties.columns.compliance')}
                    </span>
                    <ComplianceBadge compliance={property.compliance} />
                </div>
            </div>

            <PropertyQuickLinks property={property} tiles className={cn('relative z-10 border-t border-border/70 px-4 py-3 sm:px-5', fade)} />
        </article>
    );
}

/**
 * The property list as picture cards: the name, place and status on the
 * cover, occupancy of all its units as a ring and a bar, how many rooms,
 * shops and apartments it has, this month's estimated, received and pending
 * rent, compliance, and links to the pages it is run from.
 */
export default function PropertiesGrid({ properties, currency }) {
    return (
        <div className="grid grid-cols-1 gap-5 bg-muted/40 p-4 sm:p-5 md:grid-cols-2 lg:p-6 xl:grid-cols-3 2xl:gap-6">
            {properties.map((property, index) => (
                <PropertyGridCard key={property.id} property={property} currency={currency} index={index} />
            ))}
        </div>
    );
}
