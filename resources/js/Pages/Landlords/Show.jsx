import { DetailList, SectionCard } from '@/Components/DetailCards';
import FlashMessages from '@/Components/FlashMessages';
import { PartyTypeBadge } from '@/Components/LeasingBadges';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link } from '@inertiajs/react';
import {
    Building2Icon,
    ChevronsDownUpIcon,
    ChevronsUpDownIcon,
    FileSignatureIcon,
    FileTextIcon,
    InfoIcon,
    KeyRoundIcon,
    PencilIcon,
    StickyNoteIcon,
    UserIcon,
    WalletIcon,
} from 'lucide-react';
import { useState } from 'react';
import DocumentsOnFile from '../HeadLeases/Partials/DocumentsOnFile';
import { LeaseRow, Warning } from '../Properties/Partials/HeadLeases';
import { Kicker } from '../Properties/Partials/Statement';

/**
 * A phone number or email address that can be pressed to call or write.
 */
function ContactLink({ href, children }) {
    return (
        <a href={href} dir="ltr" className="text-brand-ink underline-offset-4 hover:underline">
            {children}
        </a>
    );
}

/**
 * Everything on record about the landlord: registration, contact and bank
 * details side by side, then their notes and the properties leased from
 * them. Details not filled in show a dash.
 */
function LandlordDetails({ landlord, properties }) {
    const { t, formatDate } = useTranslation();
    const can = useCan();
    const isCompany = landlord.landlord_type === 'company';
    const groups = [
        {
            key: 'registration',
            title: t('leasing.landlords.show.registration'),
            rows: [
                { label: t('leasing.landlords.form.fields.type'), value: t(`leasing.partyTypes.${landlord.landlord_type}`) },
                isCompany
                    ? { label: t('leasing.landlords.form.fields.tradeLicense'), value: landlord.trade_license_number }
                    : { label: t('leasing.landlords.form.fields.idNumber'), value: landlord.id_number && <span dir="ltr">{landlord.id_number}</span> },
                { label: t('leasing.landlords.form.fields.trn'), value: landlord.tax_registration_number && <span className="font-mono">{landlord.tax_registration_number}</span> },
            ],
        },
        {
            key: 'contact',
            title: t('leasing.landlords.form.contact.title'),
            rows: [
                { label: t('leasing.landlords.form.fields.contactPerson'), value: landlord.contact_person_name && <span dir="auto">{landlord.contact_person_name}</span> },
                { label: t('leasing.landlords.form.fields.phone'), value: landlord.phone && <ContactLink href={`tel:${landlord.phone.replace(/\s+/g, '')}`}>{landlord.phone}</ContactLink> },
                { label: t('leasing.landlords.form.fields.email'), value: landlord.email && <ContactLink href={`mailto:${landlord.email}`}>{landlord.email}</ContactLink> },
                {
                    label: t('leasing.landlords.form.fields.address'),
                    value: landlord.address && (
                        <span dir="auto" className="whitespace-pre-line">
                            {landlord.address}
                        </span>
                    ),
                },
            ],
        },
        {
            key: 'bank',
            title: t('leasing.landlords.form.bank.title'),
            rows: [
                { label: t('leasing.landlords.form.fields.bankName'), value: landlord.bank_name },
                { label: t('leasing.landlords.form.fields.accountName'), value: landlord.account_name && <span dir="auto">{landlord.account_name}</span> },
                {
                    label: t('leasing.landlords.form.fields.iban'),
                    value: landlord.iban && (
                        <span dir="ltr" className="font-mono text-[0.8125rem] tracking-wide">
                            {landlord.iban.replace(/(.{4})/g, '$1 ').trim()}
                        </span>
                    ),
                },
            ],
        },
    ];

    return (
        <SectionCard icon={isCompany ? Building2Icon : UserIcon} title={t('leasing.landlords.show.details')} description={t('leasing.landlords.show.detailsDescription')}>
            <div className="flex flex-col gap-6">
                <div className="grid gap-6 md:grid-cols-3 md:gap-0 md:divide-x md:divide-foreground/[0.08]">
                    {groups.map((group) => (
                        <section key={group.key} aria-label={group.title} className="flex min-w-0 flex-col gap-3 md:px-6 md:first:ps-0 md:last:pe-0">
                            <Kicker>{group.title}</Kicker>
                            <DetailList columns={1} rows={group.rows} />
                        </section>
                    ))}
                </div>

                {landlord.notes && (
                    <p dir="auto" className="flex items-start gap-2 border-t border-foreground/[0.08] pt-4 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
                        <StickyNoteIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                        {landlord.notes}
                    </p>
                )}

                <div className="flex flex-col gap-2.5 border-t border-foreground/[0.08] pt-4">
                    <Kicker>{t('leasing.landlords.show.properties')}</Kicker>
                    {properties.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                            {properties.map((property) => {
                                const content = (
                                    <>
                                        <Building2Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                                        <span dir="auto">{property.name}</span>
                                        <span className="font-mono text-muted-foreground">{property.code}</span>
                                        {property.city && <span className="text-muted-foreground">· {property.city}</span>}
                                    </>
                                );
                                const className = cn(
                                    'inline-flex h-8 items-center gap-1.5 rounded-full bg-card px-3 text-xs font-medium ring-1 ring-foreground/10',
                                    property.status === 'inactive' && 'opacity-60',
                                );

                                return can('properties.view') ? (
                                    <Link key={property.id} href={route('properties.show', property.id)} className={cn(className, 'transition-colors hover:bg-accent hover:text-brand-ink')}>
                                        {content}
                                    </Link>
                                ) : (
                                    <span key={property.id} className={className}>
                                        {content}
                                    </span>
                                );
                            })}
                        </div>
                    ) : (
                        <p className="text-sm text-muted-foreground">{t('leasing.landlords.show.noProperties')}</p>
                    )}
                </div>

                {landlord.createdAt && <p className="text-xs text-muted-foreground">{t('leasing.landlords.show.addedOn', { date: formatDate(landlord.createdAt) })}</p>}
            </div>
        </SectionCard>
    );
}

/**
 * The rent paid to the landlord at a glance: running leases and their rent
 * and deposits, then, for those who may see cheques, what has been paid,
 * is left to pay and is due next, with warnings for cheques past their
 * date, to write now or bounced.
 */
function MoneySummary({ rent, money, currency }) {
    const { t, formatCurrency, formatNumber, formatDate } = useTranslation();
    const figures = [
        { key: 'leases', label: t('leasing.landlords.show.activeLeases'), value: formatNumber(rent.activeLeases) },
        { key: 'rent', label: t('leasing.landlords.show.annualRent'), value: formatCurrency(rent.annualRent, currency) },
        { key: 'deposits', label: t('leasing.landlords.show.deposits'), value: formatCurrency(rent.deposits, currency) },
        ...(money
            ? [
                  { key: 'year', label: t('leasing.landlords.show.paidThisYear'), value: formatCurrency(money.paidThisYear, currency), tone: money.paidThisYear > 0 && 'text-success' },
                  { key: 'paid', label: t('leasing.landlords.show.paidTotal'), value: formatCurrency(money.paid, currency), tone: money.paid > 0 && 'text-success' },
                  { key: 'left', label: t('leasing.landlords.show.leftToPay'), value: formatCurrency(money.outstanding, currency), tone: money.outstanding > 0 && 'text-gold-ink' },
                  {
                      key: 'next',
                      label: t('leasing.landlords.show.nextCheque'),
                      value: money.nextPayment ? formatCurrency(money.nextPayment.amount, currency) : t('propertyShow.lease.allPaid'),
                      detail: money.nextPayment && formatDate(money.nextPayment.dueDate),
                      tone: !money.nextPayment && 'text-success',
                  },
              ]
            : []),
    ];

    return (
        <SectionCard icon={WalletIcon} iconTone="green" title={t('leasing.landlords.show.money')} description={t('leasing.landlords.show.moneyDescription')}>
            <div className="flex flex-col gap-4">
                <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 2xl:grid-cols-7">
                    {figures.map((figure) => (
                        <div key={figure.key} className="flex min-w-0 flex-col gap-0.5">
                            <dt className="truncate text-xs text-muted-foreground">{figure.label}</dt>
                            <dd className={cn('truncate font-heading text-base font-bold tabular-nums', figure.tone)} title={figure.value}>
                                {figure.value}
                            </dd>
                            {figure.detail && <dd className="truncate text-xs text-muted-foreground tabular-nums">{figure.detail}</dd>}
                        </div>
                    ))}
                </dl>

                {money && (money.overdue > 0 || money.toWrite > 0 || money.bounced > 0) && (
                    <div className="flex flex-col gap-2">
                        {money.overdue > 0 && <Warning tone="danger">{t('propertyShow.lease.overdue', { count: money.overdue })}</Warning>}
                        {money.bounced > 0 && <Warning tone="danger">{t('leasing.landlords.show.bounced', { count: money.bounced })}</Warning>}
                        {money.toWrite > 0 && <Warning tone="gold">{t('propertyShow.lease.toWrite', { count: money.toWrite })}</Warning>}
                    </div>
                )}
            </div>
        </SectionCard>
    );
}

/**
 * Every lease with the landlord, newest first, each open on all of its
 * cheques, which can be paid, recorded, cancelled or replaced in place.
 */
function Leases({ landlord, leases, chequeStatuses, banks, currency }) {
    const { t } = useTranslation();
    const can = useCan();
    const withCheques = leases.filter((lease) => lease.cheques !== null);
    const [openIds, setOpenIds] = useState(() => withCheques.map((lease) => lease.id));
    const allOpen = withCheques.length > 0 && withCheques.every((lease) => openIds.includes(lease.id));
    const mayMove = can('cheques.status') && withCheques.some((lease) => lease.cheques.length > 0);

    return (
        <SectionCard
            icon={KeyRoundIcon}
            iconTone="gold"
            title={t('leasing.landlords.show.leases')}
            description={t('leasing.landlords.show.leasesDescription')}
            action={
                can('cheques.view') &&
                withCheques.length > 0 && (
                    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route('cheques.index', { direction: ['issued'], search: landlord.name })} />}>
                        {t('leasing.landlords.show.allCheques')}
                    </Button>
                )
            }
            flush
        >
            {leases.length === 0 ? (
                <p className="px-4 py-5 text-sm text-muted-foreground sm:px-5 lg:px-6">{t('leasing.landlords.show.noLeases')}</p>
            ) : (
                <>
                    {(mayMove || withCheques.length > 1) && (
                        <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5 lg:px-6">
                            {mayMove && (
                                <p className="flex items-start gap-2 text-[0.8125rem] text-muted-foreground">
                                    <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                                    {t('propertyShow.lease.chequesHint')}
                                </p>
                            )}
                            {withCheques.length > 1 && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="shrink-0 self-start sm:ms-auto"
                                    onClick={() => setOpenIds(allOpen ? [] : withCheques.map((lease) => lease.id))}
                                >
                                    {allOpen ? <ChevronsDownUpIcon data-icon="inline-start" /> : <ChevronsUpDownIcon data-icon="inline-start" />}
                                    {allOpen ? t('propertyShow.contracts.closeAll') : t('propertyShow.contracts.openAll')}
                                </Button>
                            )}
                        </div>
                    )}
                    <div className="flex flex-col divide-y border-t">
                        {leases.map((lease) => (
                            <LeaseRow
                                key={lease.id}
                                lease={lease}
                                currency={currency}
                                chequeStatuses={chequeStatuses}
                                banks={banks}
                                isOpen={openIds.includes(lease.id)}
                                onOpenChange={(isOpen) => setOpenIds((ids) => (isOpen ? [...ids, lease.id] : ids.filter((id) => id !== lease.id)))}
                                showProperty
                            />
                        ))}
                    </div>
                </>
            )}
        </SectionCard>
    );
}

/**
 * Everything about one landlord, top to bottom: their details, the rent
 * and cheques paid to them, every lease with all of its cheques, and the
 * documents filed under those leases.
 */
export default function Show({ landlord, rent, money, properties, leases, documents, chequeStatuses, banks, currency }) {
    const { t } = useTranslation();
    const can = useCan();

    return (
        <DashboardLayout>
            <Head title={landlord.name} />

            <PageHeader
                breadcrumbs={[{ label: t('nav.landlordsMenu') }, { label: t('leasing.landlords.title'), href: route('landlords.index') }, { label: landlord.name }]}
                title={landlord.name}
                badge={<PartyTypeBadge type={landlord.landlord_type} />}
                description={landlord.contact_person_name}
                actions={
                    <>
                        {can('landlords.edit') && (
                            <Button variant="outline" nativeButton={false} render={<Link href={route('landlords.edit', landlord.id)} />}>
                                <PencilIcon data-icon="inline-start" />
                                {t('leasing.common.edit')}
                            </Button>
                        )}
                        {can('head_leases.create') && (
                            <Button nativeButton={false} render={<Link href={route('head-leases.create', { landlord: landlord.id })} />}>
                                <FileSignatureIcon data-icon="inline-start" />
                                {t('leasing.landlords.newLease')}
                            </Button>
                        )}
                    </>
                }
            />

            <FlashMessages />

            <div className="flex flex-col gap-6">
                <LandlordDetails landlord={landlord} properties={properties} />
                <MoneySummary rent={rent} money={money} currency={currency} />
                <Leases landlord={landlord} leases={leases} chequeStatuses={chequeStatuses} banks={banks} currency={currency} />
                <SectionCard icon={FileTextIcon} iconTone="navy" title={t('leasing.landlords.show.documents')} description={t('leasing.landlords.show.documentsDescription')}>
                    {documents.length > 0 ? <DocumentsOnFile documents={documents} /> : <p className="text-sm text-muted-foreground">{t('leasing.landlords.show.noDocuments')}</p>}
                </SectionCard>
            </div>
        </DashboardLayout>
    );
}
