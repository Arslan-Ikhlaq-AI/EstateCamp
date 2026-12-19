import ChequeSchedule from '@/Components/ChequeSchedule';
import { DetailList, SectionCard } from '@/Components/DetailCards';
import FlashMessages from '@/Components/FlashMessages';
import { LeaseStatusBadge } from '@/Components/LeasingBadges';
import PostButton from '@/Components/PostButton';
import PageHeader from '@/Components/PageHeader';
import PropertyCover from '@/Components/PropertyCover';
import RentFreeBanner from '@/Components/RentFreeBanner';
import StatCard from '@/Components/StatCard';
import VatCard from '@/Components/VatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useLeasingFormat } from '@/hooks/use-leasing-format';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link } from '@inertiajs/react';
import {
    BanknoteIcon,
    CalendarClockIcon,
    CircleCheckIcon,
    DoorOpenIcon,
    ExternalLinkIcon,
    FilePlusIcon,
    GiftIcon,
    HouseIcon,
    PencilIcon,
    PercentIcon,
    RefreshCwIcon,
    WalletCardsIcon,
    StoreIcon,
    WalletIcon,
} from 'lucide-react';
import DocumentsOnFile from './Partials/DocumentsOnFile';

/**
 * Whole months a lease covers, counting its last day (1 Jan to 31 Dec is 12).
 */
function leaseMonths(start, end) {
    const from = new Date(`${start}T00:00:00`);
    const to = new Date(`${end}T00:00:00`);
    to.setDate(to.getDate() + 1);

    return Math.max((to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) - (to.getDate() < from.getDate() ? 1 : 0), 1);
}

/**
 * One count of what the property holds, linking to that list for the property.
 */
function UnitTile({ icon: Icon, label, value, detail, href }) {
    return (
        <Link
            href={href}
            className="group/tile flex flex-col gap-1 rounded-xl bg-muted/50 p-3 ring-1 ring-foreground/[0.06] transition-colors hover:bg-accent hover:ring-brand-cyan/30"
        >
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className="size-3.5" />
                {label}
            </span>
            <span className="font-heading text-xl font-bold tabular-nums group-hover/tile:text-brand-ink">{value}</span>
            {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
        </Link>
    );
}

/**
 * The security deposit given to the landlord and how it was paid, with
 * its photos: the receipt or transfer, or both sides of the cheque.
 */
function DepositCard({ deposit, amount, currency }) {
    const { t, formatCurrency, formatDate } = useTranslation();
    const isCheque = deposit.deposit_method === 'cheque';
    const photos = [deposit.deposit_front_image_url, deposit.deposit_back_image_url].filter(Boolean);

    return (
        <SectionCard title={t('leasing.deposit.title')}>
            <div className="flex flex-col gap-4">
                <DetailList
                    columns={1}
                    rows={[
                        { label: t('leasing.deposit.amount'), value: formatCurrency(amount, currency) },
                        { label: t('leasing.deposit.show.paidBy'), value: deposit.deposit_method ? t(`leasing.deposit.methods.${deposit.deposit_method}`) : t('leasing.deposit.show.notRecorded') },
                        ...(isCheque
                            ? [
                                  { label: t('leasing.cheques.fields.number'), value: deposit.deposit_cheque_number && <span className="font-mono">{deposit.deposit_cheque_number}</span> },
                                  { label: t('leasing.cheques.fields.bank'), value: deposit.deposit_bank_name },
                                  { label: t('leasing.cheques.fields.chequeDate'), value: deposit.deposit_cheque_date ? formatDate(deposit.deposit_cheque_date) : t('leasing.deposit.openCheque') },
                              ]
                            : []),
                    ]}
                />
                {photos.length > 0 && (
                    <div className="grid grid-cols-2 gap-2">
                        {photos.map((url) => (
                            <a key={url} href={url} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg ring-1 ring-foreground/10 transition-opacity hover:opacity-90">
                                <img src={url} alt={t('leasing.deposit.show.photo')} className="aspect-[2.2/1] w-full object-cover" />
                            </a>
                        ))}
                    </div>
                )}
            </div>
        </SectionCard>
    );
}

export default function Show({ lease, property, documents, stats, cheques, banks, chequeStatuses, currency }) {
    const { t, tOr, formatCurrency, formatMoney, formatDate, formatNumber, formatPercent } = useTranslation();
    const can = useCan();
    const filter = { properties: [property.code] };
    const place = [property.area, property.city].filter(Boolean).join(', ');
    const { period } = useLeasingFormat();
    const canRenew = ['active', 'expired'].includes(lease.status) && lease.renewal === null;

    return (
        <DashboardLayout>
            <Head title={lease.number} />

            <PageHeader
                breadcrumbs={[{ label: t('nav.landlordsMenu') }, { label: t('leasing.headLeases.title'), href: route('head-leases.index') }, { label: lease.number }]}
                title={lease.number}
                badge={<LeaseStatusBadge status={lease.status} />}
                description={
                    <span>
                        <Link href={route('landlords.show', lease.landlordId)} className="underline-offset-4 hover:text-brand-ink hover:underline" dir="auto">
                            {lease.landlordName}
                        </Link>{' '}
                        · <span dir="auto">{lease.property.name}</span> · {period(lease.startDate, lease.endDate)}
                    </span>
                }
                actions={
                    <>
                        {can('head_leases.edit') && (
                            <Button variant="outline" nativeButton={false} render={<Link href={route('head-leases.edit', lease.id)} />}>
                                <PencilIcon data-icon="inline-start" />
                                {t('leasing.common.edit')}
                            </Button>
                        )}
                        {canRenew && can('head_leases.create') && (
                            <Button nativeButton={false} render={<Link href={route('head-leases.create', { renew: lease.id })} />}>
                                <RefreshCwIcon data-icon="inline-start" />
                                {t('leasing.headLeases.renew')}
                            </Button>
                        )}
                    </>
                }
            />

            <FlashMessages errorKeys={['action', 'cheques']} />

            {lease.rentFree && <RentFreeBanner lease={lease} />}

            <section aria-label={t('leasing.headLeases.stats.label')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                <StatCard
                    icon={BanknoteIcon}
                    label={t('leasing.headLeases.form.fields.annualRent')}
                    value={formatCurrency(lease.annualRent, currency)}
                    detail={t('leasing.headLeases.instalments', { count: lease.paymentsPerYear, amount: formatCurrency(lease.installmentAmount, currency) })}
                />
                <StatCard
                    icon={CircleCheckIcon}
                    tone="success"
                    label={t('leasing.headLeases.show.paid')}
                    value={formatCurrency(stats.paid, currency)}
                    detail={t('leasing.headLeases.show.paidDetail')}
                />
                <StatCard
                    icon={WalletIcon}
                    tone={stats.overdue > 0 || stats.toWrite > 0 ? 'warning' : 'primary'}
                    label={t('leasing.headLeases.stats.outstanding')}
                    value={formatCurrency(stats.outstanding, currency)}
                    detail={
                        stats.toWrite > 0
                            ? t('leasing.cheques.schedule.attention', { count: stats.toWrite })
                            : stats.overdue > 0
                              ? t('leasing.headLeases.stats.overdueDetail', { count: stats.overdue })
                              : t('leasing.headLeases.stats.outstandingDetail')
                    }
                />
                <StatCard
                    icon={CalendarClockIcon}
                    label={t('leasing.headLeases.stats.next')}
                    value={stats.nextPayment ? formatMoney(stats.nextPayment.amount, currency) : '—'}
                    detail={stats.nextPayment ? formatDate(stats.nextPayment.dueDate) : t('leasing.landlords.stats.nothingDue')}
                />
            </section>

            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
                <div className="flex min-w-0 flex-col gap-6">
                    <SectionCard
                        title={t('leasing.headLeases.show.property')}
                        description={t('leasing.headLeases.show.propertyDescription')}
                        action={
                            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route('properties.show', property.id)} />}>
                                <ExternalLinkIcon data-icon="inline-start" />
                                {t('leasing.headLeases.show.openProperty')}
                            </Button>
                        }
                    >
                        <div className="flex flex-col gap-5 sm:flex-row">
                            <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/[0.08] sm:w-56">
                                <PropertyCover src={property.cover_image_url} />
                            </div>
                            <div className="flex min-w-0 flex-1 flex-col gap-4">
                                <div className="flex flex-col gap-1">
                                    <Link href={route('properties.show', property.id)} dir="auto" className="font-heading text-lg font-bold hover:text-brand-ink">
                                        {property.name}
                                    </Link>
                                    <span className="text-sm text-muted-foreground">
                                        {[
                                            property.code,
                                            property.type && tOr(`propertyTypes.${property.type.slug}`, property.type.name),
                                            property.address || place,
                                            property.total_floors && property.total_units
                                                ? t('leasing.headLeases.show.size', { floors: property.total_floors, units: property.total_units })
                                                : null,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </span>
                                </div>
                                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                                    <UnitTile
                                        icon={DoorOpenIcon}
                                        label={t('nav.rooms')}
                                        value={formatNumber(property.rooms)}
                                        detail={t('leasing.headLeases.show.roomsVacant', { count: property.roomOccupancy.available })}
                                        href={route('rooms.index', filter)}
                                    />
                                    <UnitTile
                                        icon={PercentIcon}
                                        label={t('properties.stats.occupancy')}
                                        value={property.roomOccupancy.occupancyRate === null ? '—' : formatPercent(property.roomOccupancy.occupancyRate)}
                                        detail={t('leasing.headLeases.show.roomsOccupied', {
                                            occupied: property.roomOccupancy.occupied,
                                            total: property.roomOccupancy.occupied + property.roomOccupancy.available,
                                        })}
                                        href={route('rooms.index', filter)}
                                    />
                                    <UnitTile icon={StoreIcon} label={t('nav.shops')} value={formatNumber(property.shops)} href={route('shops.index', filter)} />
                                    <UnitTile icon={HouseIcon} label={t('nav.apartments')} value={formatNumber(property.apartments)} href={route('apartments.index', filter)} />
                                </div>
                            </div>
                        </div>
                    </SectionCard>

                    <SectionCard
                        title={t('leasing.cheques.schedule.title')}
                        description={t('leasing.cheques.schedule.description.issued')}
                        flush
                        action={
                            can('head_leases.edit') && (
                                <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route('head-leases.edit', lease.id)} />}>
                                    <PencilIcon data-icon="inline-start" />
                                    {t('leasing.cheques.actions.record')}
                                </Button>
                            )
                        }
                    >
                        {cheques.length === 0 ? (
                            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-5 lg:px-6">
                                <p className="max-w-xl text-sm text-muted-foreground">{t('leasing.cheques.schedule.setUpDescription')}</p>
                                {can('cheques.schedule') && (
                                    <PostButton href={route('head-leases.cheques.store', lease.id)} icon={WalletCardsIcon}>
                                        {t('leasing.cheques.schedule.setUp')}
                                    </PostButton>
                                )}
                            </div>
                        ) : (
                            <ChequeSchedule cheques={cheques} currency={currency} statuses={chequeStatuses} banks={banks} />
                        )}
                    </SectionCard>

                    <SectionCard
                        title={t('leasing.headLeases.show.documents')}
                        description={t('leasing.headLeases.show.documentsDescription')}
                        action={
                            can('head_leases.edit') && (
                                <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route('head-leases.edit', lease.id)} />}>
                                    <FilePlusIcon data-icon="inline-start" />
                                    {t('leasing.headLeases.show.addDocuments')}
                                </Button>
                            )
                        }
                    >
                        {documents.length > 0 ? (
                            <DocumentsOnFile documents={documents} leaseId={lease.id} />
                        ) : (
                            <p className="text-sm text-muted-foreground">{t('leasing.headLeases.show.noDocuments')}</p>
                        )}
                    </SectionCard>

                    {lease.notes && (
                        <SectionCard title={t('leasing.common.notes')}>
                            <p dir="auto" className="text-sm leading-relaxed whitespace-pre-line">{lease.notes}</p>
                        </SectionCard>
                    )}
                </div>

                <div className="flex flex-col gap-6">
                    <SectionCard title={t('leasing.headLeases.show.terms')}>
                        <DetailList
                            columns={1}
                            rows={[
                                { label: t('leasing.common.status'), value: <LeaseStatusBadge status={lease.status} /> },
                                {
                                    label: t('leasing.common.property'),
                                    value: (
                                        <Link href={route('properties.show', property.id)} dir="auto" className="underline-offset-4 hover:text-brand-ink hover:underline">
                                            {`${property.name} · ${property.code}`}
                                        </Link>
                                    ),
                                },
                                { label: t('leasing.common.startDate'), value: formatDate(lease.startDate) },
                                { label: t('leasing.common.endDate'), value: formatDate(lease.endDate) },
                                ...(lease.rentFree
                                    ? [
                                          {
                                              label: t('leasing.rentFree.title'),
                                              value: (
                                                  <span className="flex flex-col gap-0.5">
                                                      <span className="flex flex-wrap items-center gap-1.5 font-medium">
                                                          <GiftIcon className="size-3.5 text-success" />
                                                          {t('leasing.rentFree.months', { count: lease.rentFree.months })} · {t(`leasing.rentFree.at.${lease.rentFree.at}`)}
                                                          {lease.rentFree.isNow && <Badge variant="success">{t('leasing.rentFree.now')}</Badge>}
                                                      </span>
                                                      <span className="text-muted-foreground tabular-nums">
                                                          {t('leasing.rentFree.period', { period: period(lease.rentFree.from, lease.rentFree.until) })}
                                                      </span>
                                                  </span>
                                              ),
                                          },
                                          { label: t('leasing.rentFree.holdsUntil'), value: formatDate(lease.possessionEndDate) },
                                      ]
                                    : []),
                                {
                                    label: t('leasing.headLeases.show.length'),
                                    value: [
                                        t('leasing.headLeases.show.months', { count: leaseMonths(lease.startDate, lease.endDate) }),
                                        ...(lease.rentFree ? [t('leasing.rentFree.badge', { count: lease.rentFree.months })] : []),
                                        lease.daysLeft < 0
                                            ? t('leasing.headLeases.show.ended', { date: formatDate(lease.possessionEndDate) })
                                            : t('leasing.common.daysLeft', { count: lease.daysLeft }),
                                    ].join(' · '),
                                },
                                { label: t('leasing.headLeases.form.fields.annualRent'), value: formatCurrency(lease.annualRent, currency) },
                                {
                                    label: t('leasing.headLeases.form.fields.paymentsPerYear'),
                                    value: t('leasing.headLeases.instalments', { count: lease.paymentsPerYear, amount: formatCurrency(lease.installmentAmount, currency) }),
                                },
                                { label: t('leasing.common.ejariNumber'), value: lease.ejariNumber },
                                {
                                    label: t('leasing.headLeases.form.fields.noticeDays'),
                                    value: lease.noticePeriodDays === null ? null : t('leasing.common.days', { count: lease.noticePeriodDays }),
                                },
                                {
                                    label: t('leasing.headLeases.show.renewedFrom'),
                                    value: lease.renewedFrom && (
                                        <Link href={route('head-leases.show', lease.renewedFrom.id)} className="underline-offset-4 hover:text-brand-ink hover:underline">
                                            {lease.renewedFrom.number}
                                        </Link>
                                    ),
                                },
                                {
                                    label: t('leasing.headLeases.show.renewedBy'),
                                    value: lease.renewal && (
                                        <Link href={route('head-leases.show', lease.renewal.id)} className="underline-offset-4 hover:text-brand-ink hover:underline">
                                            {lease.renewal.number}
                                        </Link>
                                    ),
                                },
                            ]}
                        />
                    </SectionCard>

                    <VatCard vat={lease.vat} currency={currency} direction="out" />

                    {lease.securityDeposit > 0 && <DepositCard deposit={lease.deposit} amount={lease.securityDeposit} currency={currency} />}

                    <SectionCard title={t('leasing.headLeases.show.landlord')}>
                        <DetailList
                            columns={1}
                            rows={[
                                {
                                    label: t('leasing.landlords.columns.name'),
                                    value: (
                                        <Link href={route('landlords.show', lease.landlord.id)} className="underline-offset-4 hover:text-brand-ink hover:underline" dir="auto">
                                            {lease.landlord.name}
                                        </Link>
                                    ),
                                },
                                { label: t('leasing.landlords.form.fields.type'), value: t(`leasing.partyTypes.${lease.landlord.landlord_type}`) },
                                lease.landlord.landlord_type === 'company'
                                    ? { label: t('leasing.landlords.form.fields.tradeLicense'), value: lease.landlord.trade_license_number }
                                    : { label: t('leasing.landlords.form.fields.idNumber'), value: lease.landlord.id_number && <span dir="ltr">{lease.landlord.id_number}</span> },
                                {
                                    label: t('leasing.landlords.form.fields.trn'),
                                    value: lease.landlord.tax_registration_number && <span className="font-mono">{lease.landlord.tax_registration_number}</span>,
                                },
                                { label: t('leasing.landlords.form.fields.contactPerson'), value: lease.landlord.contact_person_name },
                                {
                                    label: t('leasing.landlords.form.fields.phone'),
                                    value: lease.landlord.phone && (
                                        <a href={`tel:${lease.landlord.phone.replace(/\s+/g, '')}`} dir="ltr" className="text-brand-ink underline-offset-4 hover:underline">
                                            {lease.landlord.phone}
                                        </a>
                                    ),
                                },
                                {
                                    label: t('leasing.landlords.form.fields.email'),
                                    value: lease.landlord.email && (
                                        <a href={`mailto:${lease.landlord.email}`} dir="ltr" className="text-brand-ink underline-offset-4 hover:underline">
                                            {lease.landlord.email}
                                        </a>
                                    ),
                                },
                                {
                                    label: t('leasing.landlords.form.fields.address'),
                                    value: lease.landlord.address && (
                                        <span dir="auto" className="whitespace-pre-line">
                                            {lease.landlord.address}
                                        </span>
                                    ),
                                },
                                { label: t('leasing.landlords.form.fields.bankName'), value: lease.landlord.bank_name },
                                { label: t('leasing.landlords.form.fields.accountName'), value: lease.landlord.account_name && <span dir="auto">{lease.landlord.account_name}</span> },
                                {
                                    label: t('leasing.landlords.form.fields.iban'),
                                    value: lease.landlord.iban && (
                                        <span dir="ltr" className="font-mono text-[0.8125rem] tracking-wide">
                                            {lease.landlord.iban.replace(/(.{4})/g, '$1 ').trim()}
                                        </span>
                                    ),
                                },
                                {
                                    label: t('leasing.common.notes'),
                                    value: lease.landlord.notes && (
                                        <span dir="auto" className="whitespace-pre-line">
                                            {lease.landlord.notes}
                                        </span>
                                    ),
                                },
                            ]}
                        />
                    </SectionCard>
                </div>
            </div>

        </DashboardLayout>
    );
}
