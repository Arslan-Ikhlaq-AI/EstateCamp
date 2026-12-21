import Money from '@/Components/Money';
import PageHeader from '@/Components/PageHeader';
import PeriodFilter, { usePeriodLabel } from '@/Components/PeriodFilter';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowDownLeftIcon,
    ArrowUpRightIcon,
    BadgePercentIcon,
    BanknoteIcon,
    Building2Icon,
    CoinsIcon,
    FileKeyIcon,
    KeyRoundIcon,
    MapPinIcon,
    PercentIcon,
    PiggyBankIcon,
    ReceiptIcon,
    ScrollTextIcon,
    SearchIcon,
    ShieldCheckIcon,
    UsersIcon,
    WrenchIcon,
    ZapIcon,
} from 'lucide-react';
import { useState } from 'react';

/**
 * Named periods the filter offers, as on a property's payments page.
 */
const PERIOD_PRESETS = ['this_month', 'next_month', 'last_month', 'this_quarter', 'next_quarter', 'last_quarter', 'this_year', 'last_year'];

/**
 * How much of `estimated` is `done`, as a whole percentage, or null with nothing estimated.
 */
/**
 * The extra payments, each kind with its own line and the icon its page has
 * in the menu, for a company that counts them as revenue.
 */
const EXTRA_PAYMENT_LINES = [
    { key: 'commissions', icon: PercentIcon },
    { key: 'deposits', icon: ShieldCheckIcon },
    { key: 'extraIncome', icon: BadgePercentIcon },
];

const percentOf = (done, estimated) => (estimated > 0 ? Math.round((done / estimated) * 100) : null);

const TONES = {
    in: { bar: 'bg-emerald-500', soft: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300', text: 'text-emerald-700 dark:text-emerald-300' },
    out: { bar: 'bg-amber-500', soft: 'bg-amber-500/10 text-amber-700 dark:text-amber-300', text: 'text-amber-700 dark:text-amber-300' },
};

/**
 * A bar filled to `percent`, with the percentage beside it.
 */
function ProgressBar({ percent, tone, label }) {
    const { t } = useTranslation();

    return (
        <div className="flex items-center gap-3">
            <div
                role="meter"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent ?? 0}
                className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10"
            >
                <div className={cn('h-full rounded-full transition-[width]', TONES[tone].bar)} style={{ width: `${Math.min(percent ?? 0, 100)}%` }} />
            </div>
            <span className={cn('min-w-12 text-end text-sm font-bold tabular-nums', TONES[tone].text)}>
                {percent === null ? t('propertyPayments.overall.noEstimate') : `${percent}%`}
            </span>
        </div>
    );
}

/**
 * Each sheet in the colour of its side, as the summary at the bottom of a
 * property's payments page: a solid icon by its name, and the hue that
 * washes its header and total rows and edges it.
 */
const SHEET_TONES = {
    in: { icon: 'bg-emerald-600 text-white shadow-emerald-600/30', tint: '#059669' },
    out: { icon: 'bg-amber-500 text-white shadow-amber-500/30', tint: '#d97706' },
};

/**
 * The sheets' columns: what each line is, then its amounts.
 */
const SHEET_ROWS = {
    3: 'grid grid-cols-[minmax(8rem,1fr)_repeat(3,minmax(6rem,9rem))]',
    2: 'grid grid-cols-[minmax(8rem,1fr)_repeat(2,minmax(6rem,9rem))]',
};
const LABEL_CELL = 'flex min-w-0 items-center gap-2.5 px-4 py-2.5';
const AMOUNT_CELL = 'flex items-center justify-end px-4 py-2.5 tabular-nums';

/**
 * One side of the money as a simple sheet: a header row naming the
 * columns, a row per kind of money (an icon, its name and a short note
 * under it), and the total underneath with how far along it is.
 */
function Sheet({ tone, icon: Icon, title, columns, lines, total, currency }) {
    const row = SHEET_ROWS[columns.length];
    const amount = (value) => (value === null || value === undefined ? '—' : <Money value={value} currency={currency} />);

    return (
        <section
            aria-label={title}
            style={{ '--sheet-tint': SHEET_TONES[tone].tint }}
            className="flex flex-col overflow-x-auto rounded-xl bg-card ring-1 ring-[color-mix(in_oklab,var(--sheet-tint)_22%,var(--card))] ring-inset"
        >
            <div className={cn(row, 'bg-[color-mix(in_oklab,var(--sheet-tint)_9%,var(--card))]')}>
                <h2 className={cn(LABEL_CELL, 'h-14 py-0 font-display text-lg font-bold text-heading')}>
                    <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg shadow-md', SHEET_TONES[tone].icon)}>
                        <Icon className="size-[1.125rem]" strokeWidth={2.25} />
                    </span>
                    {title}
                </h2>
                {columns.map((column) => (
                    <span
                        key={column}
                        className={cn(
                            AMOUNT_CELL,
                            'h-14 py-0 text-end text-xs font-bold tracking-[0.04em] text-[color-mix(in_oklab,var(--sheet-tint)_70%,var(--foreground))] uppercase',
                        )}
                    >
                        {column}
                    </span>
                ))}
            </div>
            <dl className="flex flex-col">
                {lines.map((line) => (
                    <div key={line.key} className={cn(row, 'even:bg-[color-mix(in_oklab,var(--foreground)_2.2%,var(--card))]')}>
                        <dt className={LABEL_CELL}>
                            <line.icon aria-hidden="true" className="size-[1.125rem] shrink-0 text-[color-mix(in_oklab,var(--sheet-tint)_75%,var(--foreground))]" />
                            <span className="flex min-w-0 flex-col">
                                <span className="text-[0.9375rem] font-medium">{line.label}</span>
                                {line.note && <span className={cn('text-[0.8125rem] text-muted-foreground', line.noteClassName)}>{line.note}</span>}
                            </span>
                        </dt>
                        {line.amounts.map((value, index) => (
                            <dd key={columns[index]} className={cn(AMOUNT_CELL, 'text-[0.9375rem] font-semibold', (value === 0 || value === null) && 'font-normal text-muted-foreground')}>
                                {amount(value)}
                            </dd>
                        ))}
                    </div>
                ))}
            </dl>
            <div aria-hidden="true" className="flex-1" />
            <div className="border-t border-[color-mix(in_oklab,var(--sheet-tint)_20%,var(--card))] bg-[color-mix(in_oklab,var(--sheet-tint)_10%,var(--card))] text-heading">
                <dl className={row}>
                    <dt className={cn(LABEL_CELL, 'text-base font-bold')}>{total.label}</dt>
                    {total.amounts.map((value, index) => (
                        <dd key={columns[index]} className={cn(AMOUNT_CELL, 'font-display text-[1.0625rem] font-extrabold')}>
                            {amount(value)}
                        </dd>
                    ))}
                </dl>
                <div className="px-4 pb-3.5">
                    <ProgressBar percent={total.percent} tone={tone} label={total.progressLabel} />
                </div>
            </div>
        </section>
    );
}

/**
 * The money of every property in two simple sheets, as the payments page
 * keeps money in and money out apart: what was expected, received and is
 * still to come in; and what was paid and is still to pay out.
 */
function MoneySheets({ totals, withLandlord, currency }) {
    const { t } = useTranslation();
    const words = (key, values) => t(`propertyPayments.overall.${key}`, values);
    const { contractCheques: cheques, shortTerm, propertyIncome } = totals.in;
    const out = totals.out;
    const amountOf = (figure) => (typeof figure === 'object' ? figure.amount : figure);

    return (
        <div className="grid gap-5 xl:grid-cols-2">
            <Sheet
                tone="in"
                icon={ArrowDownLeftIcon}
                title={words('moneyIn')}
                currency={currency}
                columns={[words('expected'), words('received'), words('stillToReceive')]}
                lines={[
                    {
                        key: 'cheques',
                        icon: ScrollTextIcon,
                        label: words('contractCheques'),
                        note: cheques.failed.count > 0 ? words('bounced', { count: cheques.failed.count }) : words('chequesNote', { count: cheques.expected.count }),
                        noteClassName: cheques.failed.count > 0 ? 'text-destructive' : undefined,
                        amounts: [cheques.expected.amount, cheques.received.amount, cheques.waiting.amount],
                    },
                    {
                        key: 'shortTerm',
                        icon: KeyRoundIcon,
                        label: words('shortTerm'),
                        note:
                            shortTerm.awaitingApproval > 0
                                ? words('shortTermWaiting', { count: shortTerm.contracts, owing: shortTerm.owing })
                                : words('shortTermNote', { count: shortTerm.contracts, owing: shortTerm.owing }),
                        amounts: [shortTerm.due, shortTerm.received, Math.round((shortTerm.toCollect + shortTerm.awaitingApproval) * 100) / 100],
                    },
                    {
                        key: 'propertyIncome',
                        icon: CoinsIcon,
                        label: words('propertyIncome'),
                        note: words('propertyIncomeNote'),
                        amounts: [propertyIncome.amount, propertyIncome.amount, null],
                    },
                    // Only for a company that counts its extra payments as revenue: each kind on its own line.
                    ...EXTRA_PAYMENT_LINES.filter((line) => totals.in[line.key] !== undefined).map((line) => ({
                        key: line.key,
                        icon: line.icon,
                        label: words(line.key),
                        note: words(`${line.key}Note`),
                        amounts: [totals.in[line.key], totals.in[line.key], null],
                    })),
                ]}
                total={{
                    label: words('total'),
                    amounts: [totals.in.estimated, totals.in.received, totals.in.toReceive],
                    percent: percentOf(totals.in.received, totals.in.estimated),
                    progressLabel: words('receivedOfExpected'),
                }}
            />
            <Sheet
                tone="out"
                icon={ArrowUpRightIcon}
                title={words('moneyOut')}
                currency={currency}
                columns={[words('paid'), words('stillToPay')]}
                lines={[
                    withLandlord &&
                        out.landlord && {
                            key: 'landlord',
                            icon: FileKeyIcon,
                            label: words('landlordRent'),
                            amounts: [out.landlord.paid, out.landlord.toPay],
                        },
                    { key: 'contractors', icon: WrenchIcon, label: words('contractors'), amounts: [out.contractors.paid, out.contractors.toPay] },
                    {
                        key: 'utilities',
                        icon: ZapIcon,
                        label: words('utilities'),
                        note: out.utilities.metersToBill > 0 ? words('metersNotEntered', { count: out.utilities.metersToBill }) : null,
                        noteClassName: 'text-gold-ink',
                        amounts: [out.utilities.paid, null],
                    },
                    {
                        key: 'maintenance',
                        icon: ReceiptIcon,
                        label: words('maintenanceBills'),
                        note: out.maintenance.toCost > 0 ? words('notCosted', { count: out.maintenance.toCost }) : null,
                        noteClassName: 'text-gold-ink',
                        amounts: [out.maintenance.paid, amountOf(out.maintenance.toPay)],
                    },
                    { key: 'expenses', icon: BanknoteIcon, label: words('expenses'), amounts: [out.expenses.paid, amountOf(out.expenses.toPay)] },
                    out.extraPaidOut !== undefined && {
                        key: 'extraPaidOut',
                        icon: PiggyBankIcon,
                        label: words('extraPaidOut'),
                        note: words('extraPaidOutNote'),
                        amounts: [out.extraPaidOut, null],
                    },
                    out.salaries && {
                        key: 'salaries',
                        icon: UsersIcon,
                        label: words('salaries'),
                        note: words('staff', { count: out.salaries.staff }),
                        amounts: [out.salaries.paid, out.salaries.toPay],
                    },
                ].filter(Boolean)}
                total={{
                    label: words('total'),
                    amounts: [out.paid, out.toPay],
                    percent: percentOf(out.paid, out.estimated),
                    progressLabel: words('paidOfAll'),
                }}
            />
        </div>
    );
}

/**
 * A property's box: its name and place, what it was expected to bring in
 * and how much of it came in, and what it paid out and still has to pay.
 * The whole box opens the property's payments page.
 */
function PropertyBox({ card, period, currency }) {
    const { t } = useTranslation();
    const { property, figures } = card;
    const place = [property.area, property.city].filter(Boolean).join(', ');

    return (
        <Link
            href={route('properties.payments', { property: property.id, ...(period.value ? { period: period.value } : {}) })}
            aria-label={t('propertyPayments.pages.openLabel', { name: property.name })}
            className={cn(
                'group/box flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-(--card-shadow) ring-1 ring-foreground/[0.06] transition-shadow hover:ring-brand-royal/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                property.status === 'inactive' && 'opacity-60',
            )}
        >
            <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-royal/10 text-brand-royal">
                    <Building2Icon className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span dir="auto" className="truncate text-base font-semibold">
                        {property.name}
                    </span>
                    {place && (
                        <span dir="auto" className="inline-flex items-center gap-1 truncate text-[0.8125rem] text-muted-foreground">
                            <MapPinIcon aria-hidden="true" className="size-3.5 shrink-0" />
                            {place}
                        </span>
                    )}
                </div>
                <ArrowUpRightIcon className="size-4 shrink-0 text-brand-royal opacity-40 transition-opacity group-hover/box:opacity-100 rtl:-scale-x-100" />
            </div>

            <div className="flex flex-col gap-2 rounded-xl bg-muted/50 px-4 py-3">
                <dl className="grid grid-cols-3 gap-2 text-[0.8125rem]">
                    <div className="flex flex-col">
                        <dt className="text-muted-foreground">{t('propertyPayments.overall.estimated')}</dt>
                        <dd className="text-[0.9375rem] font-semibold tabular-nums"><Money value={figures.in.estimated} currency={currency} /></dd>
                    </div>
                    <div className="flex flex-col">
                        <dt className="text-muted-foreground">{t('propertyPayments.overall.received')}</dt>
                        <dd className={cn('text-[0.9375rem] font-semibold tabular-nums', TONES.in.text)}><Money value={figures.in.received} currency={currency} /></dd>
                    </div>
                    <div className="flex flex-col">
                        <dt className="text-muted-foreground">{t('propertyPayments.overall.stillToReceive')}</dt>
                        <dd className="text-[0.9375rem] font-semibold tabular-nums"><Money value={figures.in.toReceive} currency={currency} /></dd>
                    </div>
                </dl>
                <ProgressBar percent={percentOf(figures.in.received, figures.in.estimated)} tone="in" label={t('propertyPayments.overall.moneyIn')} />
            </div>

            <dl className="grid grid-cols-2 gap-3 px-1 text-[0.8125rem]">
                <div className="flex flex-col">
                    <dt className="text-muted-foreground">{t('propertyPayments.overall.paidOut')}</dt>
                    <dd className={cn('text-[0.9375rem] font-semibold tabular-nums', TONES.out.text)}><Money value={figures.out.paid} currency={currency} /></dd>
                </div>
                <div className="flex flex-col">
                    <dt className="text-muted-foreground">{t('propertyPayments.overall.stillToPay')}</dt>
                    <dd className="text-[0.9375rem] font-semibold tabular-nums"><Money value={figures.out.toPay} currency={currency} /></dd>
                </div>
            </dl>
        </Link>
    );
}

/**
 * Every property's payments: the money in and out estimated, done and
 * left with how far along each is, every figure behind them, then a box
 * per property that opens its payments page, as the properties list
 * does. A search narrows the boxes by name, code or place.
 */
export default function Overall({ period, cards, totals, withLandlord, currency }) {
    const { t } = useTranslation();
    const { range } = usePeriodLabel();
    const [search, setSearch] = useState('');
    const title = t('nav.overallPayments');
    const query = search.trim().toLowerCase();
    const shown = query === '' ? cards : cards.filter(({ property }) => [property.name, property.code, property.area, property.city].filter(Boolean).join(' ').toLowerCase().includes(query));
    const changePeriod = (value) => router.get(route('property-payments.overall'), value ? { period: value } : {}, { preserveScroll: true, preserveState: true });

    return (
        <DashboardLayout>
            <Head title={title} />

            <div className="flex flex-col gap-6">
                <PageHeader
                    breadcrumbs={[{ label: t('nav.payments') }, { label: title }]}
                    title={title}
                    description={t('propertyPayments.overall.description', { period: range(period) })}
                    actions={<PeriodFilter period={period} onChange={changePeriod} presets={PERIOD_PRESETS} allowsAll={false} compact />}
                />

                {cards.length === 0 ? (
                    <Empty className="rounded-2xl border border-dashed bg-card py-14">
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <Building2Icon />
                            </EmptyMedia>
                            <EmptyTitle>{t('propertyPayments.pages.noProperties.title')}</EmptyTitle>
                            <EmptyDescription>{t('propertyPayments.pages.noProperties.description')}</EmptyDescription>
                        </EmptyHeader>
                    </Empty>
                ) : (
                    <>
                        <MoneySheets totals={totals} withLandlord={withLandlord} currency={currency} />

                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h2 className="text-xl font-semibold">{t('propertyPayments.pages.properties', { count: cards.length })}</h2>
                            <div className="relative w-full sm:w-72">
                                <SearchIcon aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    type="search"
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder={t('propertyPayments.overall.search')}
                                    aria-label={t('propertyPayments.overall.search')}
                                    className="ps-9"
                                />
                            </div>
                        </div>

                        {shown.length === 0 ? (
                            <p className="rounded-2xl bg-muted/50 px-5 py-6 text-center text-muted-foreground">{t('propertyPayments.overall.noMatch')}</p>
                        ) : (
                            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                                {shown.map((card) => (
                                    <PropertyBox key={card.property.id} card={card} period={period} currency={currency} />
                                ))}
                            </div>
                        )}
                    </>
                )}
            </div>
        </DashboardLayout>
    );
}
