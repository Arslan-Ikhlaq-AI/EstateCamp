import DataTable from '@/Components/DataTable';
import { ListSearch } from '@/Components/ListToolbar';
import PageHeader from '@/Components/PageHeader';
import RowActions from '@/Components/RowActions';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link } from '@inertiajs/react';
import {
    ArrowUpRightIcon,
    BellRingIcon,
    CircleCheckIcon,
    CircleXIcon,
    CopyPlusIcon,
    EyeIcon,
    HourglassIcon,
    PlusIcon,
    ScrollTextIcon,
    SendIcon,
    SparklesIcon,
    XIcon,
} from 'lucide-react';
import { useState } from 'react';
import PreviewDialog from './Partials/PreviewDialog';
import { QUOTATION_STATUSES, QUOTATION_TYPES, QuotationStatusBadge, QuotationTypeTag } from './Partials/QuotationBadges';
import { ACTIVITY, QUOTATIONS, SAMPLE_CURRENCY } from './Partials/sample-quotations';
import { daysUntil, useRelativeTime } from './Partials/use-relative-time';

const TYPES = ['landlord', 'client', 'marketing'];

const STATUS_FILTERS = {
    all: () => true,
    awaiting: (quotation) => quotation.status === 'sent' || quotation.status === 'viewed',
    accepted: (quotation) => quotation.status === 'accepted',
    declined: (quotation) => quotation.status === 'declined',
    expired: (quotation) => quotation.status === 'expired',
    draft: (quotation) => quotation.status === 'draft',
};

const STATUS_ORDER = ['accepted', 'viewed', 'sent', 'declined', 'expired', 'draft'];

const ACTIVITY_STYLES = {
    opened: { icon: EyeIcon, tone: 'bg-brand-cyan/12 text-brand-ink' },
    sent: { icon: SendIcon, tone: 'bg-primary/10 text-primary dark:bg-primary/15 dark:text-brand-ink' },
    accepted: { icon: CircleCheckIcon, tone: 'bg-success/12 text-success' },
    declined: { icon: CircleXIcon, tone: 'bg-destructive/12 text-destructive' },
};

const isSent = (quotation) => quotation.status !== 'draft';
const wasOpened = (quotation) => quotation.firstViewedAt !== null;
const isDecided = (quotation) => ['accepted', 'declined', 'expired'].includes(quotation.status);

/**
 * Quotations sent to landlords (to lease their buildings), to companies
 * (to house their staff) and to prospects (marketing offers): how many were
 * opened and accepted, each kind's progress, the list to search and filter,
 * and the latest opens and answers. A preview on sample quotations.
 */
export default function Index() {
    const { t, formatNumber, formatPercent, formatCurrency, formatDate } = useTranslation();
    const can = useCan();
    const relativeTime = useRelativeTime();
    const [type, setType] = useState('all');
    const [status, setStatus] = useState('all');
    const [query, setQuery] = useState('');
    const [previewAction, setPreviewAction] = useState(null);
    const title = t('quotations.title');

    // Headline figures cover the one-to-one quotations; marketing offers count their reach instead.
    const direct = QUOTATIONS.filter((quotation) => quotation.type !== 'marketing');
    const sent = direct.filter(isSent);
    const opened = sent.filter(wasOpened);
    const decided = sent.filter(isDecided);
    const accepted = sent.filter((quotation) => quotation.status === 'accepted');
    const awaiting = QUOTATIONS.filter(STATUS_FILTERS.awaiting);
    const expiringSoon = awaiting.filter((quotation) => daysUntil(quotation.validUntil) <= 7);
    const drafts = QUOTATIONS.filter(STATUS_FILTERS.draft);

    const ofType = QUOTATIONS.filter((quotation) => type === 'all' || quotation.type === type);
    const needle = query.trim().toLocaleLowerCase();
    const rows = ofType
        .filter(STATUS_FILTERS[status])
        .filter((quotation) => needle === '' || [quotation.number, quotation.title, quotation.recipient.name, quotation.property].join(' ').toLocaleLowerCase().includes(needle));

    const newButton = can('quotations.create') && (
        <Button nativeButton={false} render={<Link href={route('quotations.create')} />}>
            <PlusIcon data-icon="inline-start" />
            {t('quotations.new')}
        </Button>
    );

    const columns = [
        {
            id: 'quotation',
            header: t('quotations.columns.quotation'),
            cell: (quotation) => (
                <div className="flex max-w-72 min-w-0 flex-col">
                    <Link href={route('quotations.show', quotation.number)} className="font-medium tabular-nums underline-offset-4 hover:text-brand-ink hover:underline">
                        {quotation.number}
                    </Link>
                    <span dir="auto" className="truncate text-xs text-muted-foreground">
                        {quotation.title}
                    </span>
                </div>
            ),
        },
        {
            id: 'recipient',
            header: t('quotations.columns.recipient'),
            cell: (quotation) => (
                <div className="flex max-w-60 min-w-0 flex-col gap-1">
                    <span dir="auto" className="truncate font-medium">
                        {quotation.recipient.name}
                    </span>
                    <QuotationTypeTag type={quotation.type} />
                </div>
            ),
        },
        {
            id: 'value',
            header: t('quotations.columns.value'),
            align: 'end',
            cell: (quotation) => (
                <div className="flex flex-col items-end">
                    <span className="font-semibold tabular-nums">
                        {quotation.type === 'marketing' && <span className="me-1 text-xs font-normal text-muted-foreground">{t('quotations.from')}</span>}
                        {formatCurrency(quotation.total, SAMPLE_CURRENCY)}
                    </span>
                    <span className="text-xs text-muted-foreground">{t(`quotations.per.${quotation.period}`)}</span>
                </div>
            ),
        },
        {
            id: 'status',
            header: t('quotations.columns.status'),
            cell: (quotation) => (
                <div className="flex flex-col items-start gap-1">
                    <QuotationStatusBadge status={quotation.status} />
                    {quotation.decidedAt && (
                        <span className="text-xs whitespace-nowrap text-muted-foreground" title={t('quotations.decidedOn', { date: formatDate(quotation.decidedAt.slice(0, 10)) })}>
                            {formatDate(quotation.decidedAt.slice(0, 10))}
                        </span>
                    )}
                </div>
            ),
        },
        {
            id: 'opened',
            header: t('quotations.columns.opened'),
            cell: (quotation) => <OpenedCell quotation={quotation} relativeTime={relativeTime} />,
        },
        {
            id: 'valid',
            header: t('quotations.columns.validUntil'),
            cell: (quotation) => {
                const daysLeft = daysUntil(quotation.validUntil);
                const isOpen = STATUS_FILTERS.awaiting(quotation);

                return (
                    <div className="flex flex-col text-sm">
                        <span>{formatDate(quotation.validUntil)}</span>
                        {isOpen && <span className={cn('text-xs', daysLeft <= 3 ? 'font-medium text-warning' : 'text-muted-foreground')}>{t('quotations.daysLeft', { count: Math.max(daysLeft, 0) })}</span>}
                    </div>
                );
            },
        },
    ];

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader
                breadcrumbs={[{ label: title }]}
                title={title}
                count={QUOTATIONS.length}
                badge={
                    <Badge variant="warning" className="h-7 rounded-lg px-2.5 text-[0.8125rem]">
                        <SparklesIcon data-icon="inline-start" />
                        {t('quotations.sampleData')}
                    </Badge>
                }
                description={t('quotations.description')}
                actions={newButton}
            />

            <section aria-label={t('quotations.stats.label')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                <StatCard
                    icon={SendIcon}
                    label={t('quotations.stats.sent')}
                    value={formatNumber(QUOTATIONS.filter(isSent).length)}
                    detail={t('quotations.stats.sentDetail', { count: drafts.length })}
                />
                <StatCard
                    icon={EyeIcon}
                    tone="violet"
                    label={t('quotations.stats.opened')}
                    value={formatPercent(sent.length > 0 ? (opened.length / sent.length) * 100 : 0)}
                    meter={sent.length > 0 ? (opened.length / sent.length) * 100 : 0}
                    detail={t('quotations.stats.openedDetail', { opened: opened.length, sent: sent.length })}
                />
                <StatCard
                    icon={CircleCheckIcon}
                    tone="success"
                    label={t('quotations.stats.winRate')}
                    value={formatPercent(decided.length > 0 ? (accepted.length / decided.length) * 100 : 0)}
                    detail={t('quotations.stats.winRateDetail', { accepted: accepted.length, decided: decided.length })}
                />
                <StatCard
                    icon={HourglassIcon}
                    tone={expiringSoon.length > 0 ? 'warning' : 'primary'}
                    label={t('quotations.stats.awaiting')}
                    value={formatNumber(awaiting.length)}
                    detail={expiringSoon.length > 0 ? t('quotations.stats.awaitingDetail', { count: expiringSoon.length }) : t('quotations.stats.awaitingNone')}
                />
            </section>

            <section aria-label={t('quotations.types.label')} className="grid gap-4 lg:grid-cols-3">
                {TYPES.map((key) => (
                    <TypeCard key={key} type={key} isActive={type === key} onToggle={() => setType((current) => (current === key ? 'all' : key))} />
                ))}
            </section>

            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
                <Card className="min-w-0 gap-0 py-0">
                    <div className="flex flex-col gap-3 border-b px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:px-6">
                        <ToggleGroup
                            aria-label={t('quotations.filters.label')}
                            variant="outline"
                            size="sm"
                            spacing={0}
                            value={[status]}
                            onValueChange={([next]) => next && setStatus(next)}
                            className="flex-wrap"
                        >
                            {Object.keys(STATUS_FILTERS).map((key) => (
                                <ToggleGroupItem key={key} value={key} className="gap-1.5 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                                    {t(`quotations.filters.${key}`)}
                                    <span className="text-xs tabular-nums opacity-70">{ofType.filter(STATUS_FILTERS[key]).length}</span>
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                        <ListSearch
                            id="quotations-search"
                            value={query}
                            onChange={setQuery}
                            placeholder={t('quotations.searchPlaceholder')}
                            label={t('quotations.searchLabel')}
                            className="w-full lg:w-64 2xl:w-80"
                        />
                    </div>

                    {type !== 'all' && (
                        <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2 text-[0.8125rem] sm:px-5 lg:px-6">
                            <QuotationTypeTag type={type} withLabel={false} />
                            <span>{t('quotations.showingType', { type: t(`quotations.types.${type}.title`) })}</span>
                            <Button variant="ghost" size="xs" onClick={() => setType('all')} className="ms-auto">
                                <XIcon data-icon="inline-start" />
                                {t('quotations.clearType')}
                            </Button>
                        </div>
                    )}

                    {rows.length > 0 ? (
                        <DataTable
                            columns={columns}
                            rows={rows}
                            rowKey="number"
                            actions={(quotation) => (
                                <RowActions
                                    label={quotation.number}
                                    items={[
                                        { label: t('quotations.actions.view'), href: route('quotations.show', quotation.number), icon: EyeIcon },
                                        ...(STATUS_FILTERS.awaiting(quotation)
                                            ? [{ label: t('quotations.actions.remind'), onClick: () => setPreviewAction(t('quotations.actions.remind')), icon: BellRingIcon }]
                                            : []),
                                        { label: t('quotations.actions.duplicate'), href: route('quotations.create', { type: quotation.type }), icon: CopyPlusIcon, permission: 'quotations.create' },
                                    ]}
                                />
                            )}
                        />
                    ) : (
                        <Empty className="py-16">
                            <EmptyHeader>
                                <EmptyMedia variant="icon">
                                    <ScrollTextIcon />
                                </EmptyMedia>
                                <EmptyTitle>{t('quotations.empty.title')}</EmptyTitle>
                                <EmptyDescription>{t('quotations.empty.description')}</EmptyDescription>
                            </EmptyHeader>
                            <EmptyContent>
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        setStatus('all');
                                        setType('all');
                                        setQuery('');
                                    }}
                                >
                                    {t('quotations.empty.reset')}
                                </Button>
                            </EmptyContent>
                        </Empty>
                    )}

                    <p className="border-t px-4 py-3 text-xs text-muted-foreground sm:px-5 lg:px-6">{t('quotations.showing', { count: rows.length, total: QUOTATIONS.length })}</p>
                </Card>

                <aside aria-label={t('quotations.funnel.title')} className="grid gap-6 md:grid-cols-2 xl:grid-cols-1">
                    <DecisionFunnel steps={[sent.length, opened.length, decided.length, accepted.length]} />

                    <Card>
                        <CardHeader>
                            <CardTitle>{t('quotations.activity.title')}</CardTitle>
                            <CardDescription>{t('quotations.activity.description')}</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <ol className="flex flex-col gap-1">
                                {ACTIVITY.map((event) => {
                                    const { icon: Icon, tone } = ACTIVITY_STYLES[event.kind];

                                    return (
                                        <li key={`${event.number}-${event.at}`}>
                                            <Link
                                                href={route('quotations.show', event.number)}
                                                className="-mx-2 flex items-start gap-3 rounded-lg p-2 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                                            >
                                                <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', tone)}>
                                                    <Icon className="size-4" />
                                                </span>
                                                <span className="flex min-w-0 flex-col">
                                                    <span className="text-[0.875rem] text-pretty">
                                                        {t(`quotations.activity.${event.kind}`, { who: event.who, number: event.number })}
                                                    </span>
                                                    <span className="text-xs text-muted-foreground">{relativeTime(event.at)}</span>
                                                </span>
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ol>
                        </CardContent>
                    </Card>
                </aside>
            </div>

            <PreviewDialog action={previewAction} onClose={() => setPreviewAction(null)} />
        </DashboardLayout>
    );
}

/**
 * Whether and how often a quotation was read; for a marketing offer, how many of the companies it went to opened it.
 */
function OpenedCell({ quotation, relativeTime }) {
    const { t, formatNumber } = useTranslation();

    if (quotation.type === 'marketing') {
        const { sent, opened } = quotation.audience;

        if (sent === 0) {
            return <span className="text-muted-foreground">—</span>;
        }

        return (
            <div className="flex w-32 flex-col gap-1.5">
                <span className="text-sm">{t('quotations.openedOf', { opened: formatNumber(opened), sent: formatNumber(sent) })}</span>
                <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-violet-500" style={{ width: `${(opened / sent) * 100}%` }} />
                </span>
            </div>
        );
    }

    if (!quotation.lastViewedAt) {
        return <span className="text-sm text-muted-foreground">{quotation.status === 'draft' ? '—' : t('quotations.notOpened')}</span>;
    }

    return (
        <div className="flex flex-col text-sm">
            <span className="flex items-center gap-1.5 font-medium">
                <EyeIcon className="size-3.5 text-brand-ink" />
                {t('quotations.views', { count: quotation.views })}
            </span>
            <span className="text-xs text-muted-foreground">{t('quotations.lastOpened', { time: relativeTime(quotation.lastViewedAt) })}</span>
        </div>
    );
}

/**
 * One kind of quotation: who it goes to, how many there are, their statuses
 * on a bar, and a link to write a new one. Pressing it narrows the list.
 */
function TypeCard({ type, isActive, onToggle }) {
    const { t, formatNumber, formatCurrency } = useTranslation();
    const can = useCan();
    const { icon: Icon, solid } = QUOTATION_TYPES[type];
    const ofType = QUOTATIONS.filter((quotation) => quotation.type === type);
    const counts = STATUS_ORDER.map((status) => ({ status, count: ofType.filter((quotation) => quotation.status === status).length })).filter((entry) => entry.count > 0);
    const acceptedValue = ofType.filter((quotation) => quotation.status === 'accepted').reduce((total, quotation) => total + quotation.total, 0);
    const reach = ofType.reduce((total, quotation) => ({ sent: total.sent + (quotation.audience?.sent ?? 0), interested: total.interested + (quotation.audience?.interested ?? 0) }), {
        sent: 0,
        interested: 0,
    });

    const summary =
        type === 'marketing'
            ? t('quotations.types.marketing.summary', { sent: formatNumber(reach.sent), interested: formatNumber(reach.interested) })
            : t(`quotations.types.${type}.summary`, { amount: formatCurrency(acceptedValue, SAMPLE_CURRENCY) });

    return (
        <article
            className={cn(
                'group/type relative flex flex-col gap-4 rounded-xl bg-card p-5 shadow-(--card-shadow) ring-1 ring-foreground/[0.07] transition-[box-shadow,translate] duration-200 hover:-translate-y-0.5 hover:shadow-(--overlay-shadow) motion-reduce:hover:translate-y-0 lg:p-6',
                isActive && 'ring-2 ring-brand-cyan',
            )}
        >
            <div className="flex items-start gap-3.5">
                <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br shadow-md inset-ring inset-ring-white/25 rtl:bg-linear-to-bl', solid)}>
                    <Icon className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <h2 className="font-heading text-base font-semibold">
                        <button type="button" onClick={onToggle} aria-pressed={isActive} className="text-start outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50">
                            {t(`quotations.types.${type}.title`)}
                        </button>
                    </h2>
                    <p className="text-[0.8125rem] text-pretty text-muted-foreground">{t(`quotations.types.${type}.audience`)}</p>
                </div>
                <span className="font-heading text-[1.75rem] leading-none font-bold tabular-nums">{formatNumber(ofType.length)}</span>
            </div>

            <div className="flex flex-col gap-2.5">
                <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    {counts.map((entry) => (
                        <span key={entry.status} className={cn('h-full first:rounded-s-full last:rounded-e-full', QUOTATION_STATUSES[entry.status].dot)} style={{ width: `${(entry.count / ofType.length) * 100}%` }} />
                    ))}
                </div>
                <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted-foreground">
                    {counts.map((entry) => (
                        <li key={entry.status} className="flex items-center gap-1.5">
                            <span aria-hidden="true" className={cn('size-2 rounded-full', QUOTATION_STATUSES[entry.status].dot)} />
                            {t(`quotations.status.${entry.status}`)}
                            <span className="font-semibold text-foreground tabular-nums">{entry.count}</span>
                        </li>
                    ))}
                </ul>
            </div>

            <div className="mt-auto flex items-center justify-between gap-3 border-t pt-3.5 text-[0.8125rem]">
                <span className="min-w-0 text-pretty text-muted-foreground">{summary}</span>
                {can('quotations.create') && (
                    <Link
                        href={route('quotations.create', { type })}
                        className="relative z-10 inline-flex shrink-0 items-center gap-1 rounded-md font-semibold text-brand-ink underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                        {t(`quotations.types.${type}.new`)}
                        <ArrowUpRightIcon className="size-3.5 rtl:-scale-x-100" />
                    </Link>
                )}
            </div>
        </article>
    );
}

/**
 * How far the one-to-one quotations got: sent, opened, answered, accepted,
 * each bar as wide as its share of those sent.
 */
function DecisionFunnel({ steps }) {
    const { t, formatNumber, formatPercent } = useTranslation();
    const [sent] = steps;
    const labels = ['sent', 'opened', 'decided', 'accepted'];
    const tones = ['from-brand-cyan/70 to-brand-cyan', 'from-brand-cyan to-[#0b72a8]', 'from-[#0b72a8] to-brand-navy dark:to-[#0b4f8a]', 'from-success/80 to-success'];

    return (
        <Card>
            <CardHeader>
                <CardTitle>{t('quotations.funnel.title')}</CardTitle>
                <CardDescription>{t('quotations.funnel.description')}</CardDescription>
            </CardHeader>
            <CardContent>
                <ol className="flex flex-col gap-3">
                    {steps.map((count, index) => {
                        const share = sent > 0 ? (count / sent) * 100 : 0;

                        return (
                            <li key={labels[index]} className="flex flex-col gap-1.5">
                                <div className="flex items-baseline justify-between gap-3 text-[0.8125rem]">
                                    <span className="font-medium">{t(`quotations.funnel.${labels[index]}`)}</span>
                                    <span className="text-muted-foreground tabular-nums">
                                        <span className="font-semibold text-foreground">{formatNumber(count)}</span>
                                        {index > 0 && <span className="ms-1.5">{formatPercent(share)}</span>}
                                    </span>
                                </div>
                                <div className="flex h-7 justify-center rounded-lg bg-muted/60">
                                    <span
                                        className={cn('h-full rounded-lg bg-linear-to-r shadow-sm rtl:bg-linear-to-l', tones[index])}
                                        style={{ width: `${Math.max(share, 4)}%` }}
                                    />
                                </div>
                            </li>
                        );
                    })}
                </ol>
            </CardContent>
        </Card>
    );
}
