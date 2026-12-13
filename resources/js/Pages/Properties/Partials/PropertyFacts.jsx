import { SectionCard } from '@/Components/DetailCards';
import PropertyCover from '@/Components/PropertyCover';
import { useLeasingFormat } from '@/hooks/use-leasing-format';
import { useCan } from '@/hooks/use-can';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { countryNameIn, flagOf } from '@/lib/places';
import { Link } from '@inertiajs/react';
import {
    ActivityIcon,
    Building2Icon,
    CalendarPlusIcon,
    CalendarRangeIcon,
    ExternalLinkIcon,
    GlobeIcon,
    HashIcon,
    KeyRoundIcon,
    LandPlotIcon,
    LayersIcon,
    LayoutGridIcon,
    MailboxIcon,
    MapIcon,
    MapPinIcon,
    MapPinnedIcon,
    PhoneIcon,
    TagIcon,
    UserRoundIcon,
} from 'lucide-react';
import { FacilityCounts } from './BuildingFacilities';
import { LEASE_WARNING_DAYS, LeaseNote, StatusBadge } from './PropertyBadges';
import { Kicker } from './Statement';

/**
 * One fact about the property: its icon on a soft tile, a label and the
 * value under it. A missing value shows a dash.
 */
function Fact({ icon: Icon, label, children }) {
    const isEmpty = children === null || children === undefined || children === '' || children === false;

    return (
        <div className="flex min-w-0 items-start gap-3">
            <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Icon className="size-4" />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-sm font-semibold break-words">{isEmpty ? <span className="font-normal text-muted-foreground">—</span> : children}</dd>
            </div>
        </div>
    );
}

function FactGroup({ title, children }) {
    return (
        <section className="flex min-w-0 flex-col gap-4">
            <Kicker>{title}</Kicker>
            <dl className="flex flex-col gap-4">{children}</dl>
        </section>
    );
}

/**
 * Everything about the property itself: its picture and facilities, what
 * it is and who owns it, where it is, and its size and on-site contact.
 * Extra location details show only once entered.
 */
export default function PropertyFacts({ property }) {
    const { t, tOr, locale, formatDate, formatNumber } = useTranslation();
    const { period } = useLeasingFormat();
    const can = useCan();
    const type = property.type ? tOr(`propertyTypes.${property.typeSlug}`, property.type) : null;
    const isLeased = property.ownership === 'leased';
    const address = property.address || [property.buildingName, property.street, property.area].filter(Boolean).join(', ');
    const unitsAdded = property.rooms + property.shops + property.apartments;
    const unitParts = [
        property.rooms > 0 && t('properties.stats.rooms', { count: property.rooms }),
        property.shops > 0 && t('properties.stats.shops', { count: property.shops }),
        property.apartments > 0 && t('properties.stats.apartments', { count: property.apartments }),
    ].filter(Boolean);
    const hasFacilities = Object.values(property.facilities).some((count) => count !== null);

    return (
        <SectionCard icon={Building2Icon} title={t('propertyShow.details.title')} description={t('propertyShow.details.description')}>
            <div className="grid gap-6 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] xl:gap-8 2xl:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
                <div className="flex flex-col gap-5">
                    <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/[0.08]">
                        <PropertyCover src={property.coverImageUrl} fallbackClassName="from-brand-navy via-chart-4 to-chart-1 text-white/40" />
                    </div>
                    {hasFacilities && (
                        <section className="flex flex-col gap-3">
                            <Kicker>{t('propertyForm.facilities.title')}</Kicker>
                            <FacilityCounts facilities={property.facilities} />
                        </section>
                    )}
                </div>

                <div className="flex min-w-0 flex-col gap-7">
                    <div className="grid gap-x-8 gap-y-7 md:grid-cols-2 2xl:grid-cols-3">
                        <FactGroup title={t('propertyShow.details.groups.property')}>
                            <Fact icon={HashIcon} label={t('propertyShow.details.number')}>
                                <span className="font-mono tracking-tight">{property.code}</span>
                            </Fact>
                            <Fact icon={TagIcon} label={t('propertyShow.details.type')}>
                                {type}
                            </Fact>
                            <Fact icon={ActivityIcon} label={t('propertyShow.details.status')}>
                                <StatusBadge status={property.status} />
                            </Fact>
                            <Fact icon={KeyRoundIcon} label={t('propertyShow.details.ownership')}>
                                {property.ownership && (
                                    <span className="flex flex-col">
                                        {t(`properties.ownership.${property.ownership}`)}
                                        {isLeased && property.landlordName && (
                                            <span dir="auto" className="text-xs font-normal text-muted-foreground">
                                                {t('propertyShow.details.from', { name: property.landlordName })}
                                            </span>
                                        )}
                                    </span>
                                )}
                            </Fact>
                            {isLeased && (
                                <Fact icon={CalendarRangeIcon} label={t('propertyShow.details.leaseTerm')}>
                                    {property.leaseStartsOn && property.leaseEndsOn && (
                                        <span className="flex flex-col gap-0.5">
                                            {property.lease && can('head_leases.view') ? (
                                                <Link href={route('head-leases.show', property.lease.id)} className="underline-offset-4 hover:text-brand-ink hover:underline">
                                                    {period(property.leaseStartsOn, property.leaseEndsOn)}
                                                </Link>
                                            ) : (
                                                period(property.leaseStartsOn, property.leaseEndsOn)
                                            )}
                                            {property.lease?.rentFree && (
                                                <span className="text-xs font-medium text-success">{t('leasing.rentFree.badge', { count: property.lease.rentFree.months })}</span>
                                            )}
                                            {property.leaseDaysLeft > LEASE_WARNING_DAYS ? (
                                                <span className="text-xs font-normal text-muted-foreground">
                                                    {t('leasing.common.daysLeft', { count: property.leaseDaysLeft })}
                                                </span>
                                            ) : (
                                                <LeaseNote property={property} className="font-medium" />
                                            )}
                                        </span>
                                    )}
                                </Fact>
                            )}
                        </FactGroup>

                        <FactGroup title={t('propertyShow.details.groups.location')}>
                            <Fact icon={GlobeIcon} label={t('propertyShow.details.country')}>
                                {property.countryCode && (
                                    <span className="flex items-center gap-2">
                                        <span aria-hidden="true" className="text-base leading-none">
                                            {flagOf(property.countryCode)}
                                        </span>
                                        {countryNameIn(property.countryCode, LOCALES[locale].intl)}
                                    </span>
                                )}
                            </Fact>
                            <Fact icon={MapPinIcon} label={t('propertyShow.details.city')}>
                                {property.city && <span dir="auto">{property.city}</span>}
                            </Fact>
                            <Fact icon={MapPinnedIcon} label={t('propertyShow.details.address')}>
                                {address && (
                                    <span dir="auto" className="font-medium">
                                        {address}
                                    </span>
                                )}
                            </Fact>
                            <Fact icon={MapIcon} label={t('propertyShow.details.map')}>
                                {property.mapUrl && (
                                    <a href={property.mapUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-ink underline-offset-4 hover:underline">
                                        {t('propertyShow.details.openMap')}
                                        <ExternalLinkIcon className="size-3.5" />
                                    </a>
                                )}
                            </Fact>
                            {property.makaniNumber && (
                                <Fact icon={LandPlotIcon} label={t('propertyForm.fields.makani')}>
                                    <span className="font-mono">{property.makaniNumber}</span>
                                </Fact>
                            )}
                            {property.plotNumber && (
                                <Fact icon={LandPlotIcon} label={t('propertyForm.fields.plot')}>
                                    {property.plotNumber}
                                </Fact>
                            )}
                            {property.poBox && (
                                <Fact icon={MailboxIcon} label={t('propertyForm.fields.poBox')}>
                                    {property.poBox}
                                </Fact>
                            )}
                        </FactGroup>

                        <FactGroup title={t('propertyShow.details.groups.building')}>
                            <Fact icon={LayersIcon} label={t('propertyShow.details.floors')}>
                                {property.totalFloors !== null && formatNumber(property.totalFloors)}
                            </Fact>
                            <Fact icon={LayoutGridIcon} label={t('propertyShow.details.units')}>
                                <span className="flex flex-col">
                                    {property.totalUnits
                                        ? t('propertyShow.details.unitsOf', { count: unitsAdded, planned: formatNumber(property.totalUnits) })
                                        : formatNumber(unitsAdded)}
                                    {unitParts.length > 0 && <span className="text-xs font-normal text-muted-foreground">{unitParts.join(' · ')}</span>}
                                </span>
                            </Fact>
                            <Fact icon={UserRoundIcon} label={t('propertyShow.details.contact')}>
                                {property.contactName && <span dir="auto">{property.contactName}</span>}
                            </Fact>
                            <Fact icon={PhoneIcon} label={t('propertyShow.details.phone')}>
                                {property.contactPhone && (
                                    <a href={`tel:${property.contactPhone}`} dir="ltr" className="text-brand-ink underline-offset-4 hover:underline">
                                        {property.contactPhone}
                                    </a>
                                )}
                            </Fact>
                            <Fact icon={CalendarPlusIcon} label={t('propertyShow.details.addedOn')}>
                                {property.createdAt && formatDate(property.createdAt)}
                            </Fact>
                        </FactGroup>
                    </div>

                    {property.notes && (
                        <section className="flex flex-col gap-2 rounded-xl bg-muted/50 p-4 ring-1 ring-foreground/[0.06]">
                            <Kicker>{t('propertyForm.fields.notes')}</Kicker>
                            <p dir="auto" className="text-sm leading-relaxed whitespace-pre-line">
                                {property.notes}
                            </p>
                        </section>
                    )}
                </div>
            </div>
        </SectionCard>
    );
}
