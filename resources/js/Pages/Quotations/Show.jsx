import { DetailList, SectionCard } from '@/Components/DetailCards';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { useCan } from '@/hooks/use-can';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link } from '@inertiajs/react';
import {
    ArrowLeftIcon,
    BellRingIcon,
    CheckIcon,
    CircleCheckIcon,
    CircleXIcon,
    ClockIcon,
    CopyIcon,
    CopyPlusIcon,
    EyeIcon,
    FileKeyIcon,
    FilePenIcon,
    FileSignatureIcon,
    HourglassIcon,
    LinkIcon,
    ListChecksIcon,
    MousePointerClickIcon,
    PrinterIcon,
    ScrollTextIcon,
    SendIcon,
    SparklesIcon,
    TimerIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Area, AreaChart, XAxis } from 'recharts';
import PreviewDialog from './Partials/PreviewDialog';
import { QUOTATION_TYPES, QuotationStatusBadge, QuotationTypeTag } from './Partials/QuotationBadges';
import QuotationDocument from './Partials/QuotationDocument';
import { SAMPLE_CURRENCY, dayFromToday, findQuotation } from './Partials/sample-quotations';
import { daysUntil, useRelativeTime } from './Partials/use-relative-time';

const CALLOUT_TONES = {
    accepted: { icon: CircleCheckIcon, box: 'bg-success/[0.06] ring-success/20', tile: 'bg-success/15 text-success' },
    declined: { icon: CircleXIcon, box: 'bg-destructive/[0.05] ring-destructive/20', tile: 'bg-destructive/12 text-destructive' },
    viewed: { icon: EyeIcon, box: 'bg-brand-cyan/[0.06] ring-brand-cyan/20', tile: 'bg-brand-cyan/15 text-brand-ink' },
    sent: { icon: SendIcon, box: 'bg-brand-cyan/[0.06] ring-brand-cyan/20', tile: 'bg-brand-cyan/15 text-brand-ink' },
    expired: { icon: HourglassIcon, box: 'bg-warning/[0.06] ring-warning/20', tile: 'bg-warning/12 text-warning' },
    draft: { icon: FilePenIcon, box: 'bg-muted/60 ring-foreground/10', tile: 'bg-muted text-muted-foreground' },
};

/** The link a reader opens their quotation with, made up from its number for the preview. */
const readerLink = (number) => `https://estatecamp.com/q/${btoa(number).replace(/[^a-zA-Z0-9]/g, '').slice(0, 12).toLowerCase()}`;

/**
 * One quotation: what became of it, the quotation as its reader sees it,
 * how they engaged with it, its timeline and its details, with the next
 * step for its status (remind, turn into a contract or lease, revise). A
 * preview on sample quotations.
 */
export default function Show() {
    const { t } = useTranslation();
    const number = route().params.quotation;
    const quotation = findQuotation(number);

    if (!quotation) {
        return (
            <DashboardLayout>
                <Head title={t('quotations.notFound.title')} />
                <PageHeader breadcrumbs={[{ label: t('quotations.title'), href: route('quotations.index') }, { label: number }]} title={number} />
                <Empty className="border bg-card py-16 shadow-(--card-shadow)">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <ScrollTextIcon />
                        </EmptyMedia>
                        <EmptyTitle>{t('quotations.notFound.title')}</EmptyTitle>
                        <EmptyDescription>{t('quotations.notFound.description')}</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                        <Button variant="outline" nativeButton={false} render={<Link href={route('quotations.index')} />}>
                            <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
                            {t('quotations.backToList')}
                        </Button>
                    </EmptyContent>
                </Empty>
            </DashboardLayout>
        );
    }

    return <QuotationPage quotation={quotation} />;
}

function QuotationPage({ quotation }) {
    const { t, formatDate } = useTranslation();
    const can = useCan();
    const [previewAction, setPreviewAction] = useState(null);
    const isAwaiting = quotation.status === 'sent' || quotation.status === 'viewed';
    const preview = (label) => () => setPreviewAction(label);

    let nextStep = null;

    if (quotation.status === 'accepted' && quotation.type === 'client' && can('contracts.create')) {
        nextStep = (
            <Button variant="brand" nativeButton={false} render={<Link href={route('contracts.create')} />}>
                <FileSignatureIcon data-icon="inline-start" />
                {t('quotations.actions.toContract')}
            </Button>
        );
    } else if (quotation.status === 'accepted' && quotation.type === 'landlord' && can('head_leases.create')) {
        nextStep = (
            <Button variant="brand" nativeButton={false} render={<Link href={route('head-leases.create')} />}>
                <FileKeyIcon data-icon="inline-start" />
                {t('quotations.actions.toLease')}
            </Button>
        );
    } else if (isAwaiting) {
        nextStep = (
            <Button onClick={preview(t('quotations.actions.remind'))}>
                <BellRingIcon data-icon="inline-start" />
                {t('quotations.actions.remind')}
            </Button>
        );
    } else if (quotation.status === 'draft') {
        nextStep = (
            <Button variant="brand" onClick={preview(t('quotations.actions.send'))}>
                <SendIcon data-icon="inline-start" />
                {t('quotations.actions.send')}
            </Button>
        );
    } else if (can('quotations.create')) {
        nextStep = (
            <Button nativeButton={false} render={<Link href={route('quotations.create', { type: quotation.type })} />}>
                <CopyPlusIcon data-icon="inline-start" />
                {t('quotations.actions.revise')}
            </Button>
        );
    }

    return (
        <DashboardLayout>
            <Head title={`${quotation.number} · ${quotation.title}`} />

            <div className="print:hidden">
                <PageHeader
                    breadcrumbs={[{ label: t('quotations.title'), href: route('quotations.index') }, { label: quotation.number }]}
                    title={quotation.title}
                    badge={<QuotationStatusBadge status={quotation.status} className="h-7 rounded-lg px-2.5 text-[0.8125rem]" />}
                    description={
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="font-medium text-foreground tabular-nums">{quotation.number}</span>
                            <QuotationTypeTag type={quotation.type} className="text-[0.875rem]" />
                            <span>{quotation.sentOn ? t('quotations.sentOn', { date: formatDate(quotation.sentOn) }) : t('quotations.createdOn', { date: formatDate(quotation.createdOn) })}</span>
                        </span>
                    }
                    actions={
                        <>
                            <Button variant="outline" onClick={() => window.print()}>
                                <PrinterIcon data-icon="inline-start" />
                                {t('quotations.actions.print')}
                            </Button>
                            {nextStep}
                        </>
                    }
                />
            </div>

            <div className="print:hidden">
                <StatusCallout quotation={quotation} />
            </div>

            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
                <div className="flex min-w-0 flex-col gap-3">
                    <p className="flex items-center gap-2 text-[0.8125rem] font-medium text-muted-foreground print:hidden">
                        <EyeIcon className="size-4" />
                        {quotation.type === 'marketing' ? t('quotations.show.readerViewMarketing') : t('quotations.show.readerView', { name: quotation.recipient.contact ?? quotation.recipient.name })}
                    </p>
                    <QuotationDocument quotation={quotation} currency={SAMPLE_CURRENCY} className="mx-auto w-full max-w-4xl print:max-w-none print:shadow-none print:ring-0" />
                </div>

                <aside aria-label={t('quotations.show.asideLabel')} className="grid gap-6 md:grid-cols-2 xl:grid-cols-1 print:hidden">
                    {quotation.type === 'marketing' ? <ReachCard quotation={quotation} /> : <EngagementCard quotation={quotation} />}
                    <TimelineCard quotation={quotation} />
                    <DetailsCard quotation={quotation} />
                </aside>
            </div>

            <PreviewDialog action={previewAction} onClose={() => setPreviewAction(null)} />
        </DashboardLayout>
    );
}

/**
 * A line on what became of the quotation, in its status's colour.
 */
function StatusCallout({ quotation }) {
    const { t, formatDate, formatNumber } = useTranslation();
    const relativeTime = useRelativeTime();
    const { icon: Icon, box, tile } = CALLOUT_TONES[quotation.status];
    const daysLeft = daysUntil(quotation.validUntil);
    const openFor = daysLeft > 0 ? t('quotations.callout.validFor', { count: daysLeft }) : t('quotations.callout.dueToday');
    let title;
    let detail = null;

    if (quotation.type === 'marketing' && quotation.status !== 'draft') {
        title = t('quotations.callout.marketing', {
            sent: formatNumber(quotation.audience.sent),
            opened: formatNumber(quotation.audience.opened),
            interested: formatNumber(quotation.audience.interested),
        });
        detail = quotation.status === 'expired' ? t('quotations.callout.expiredDetail', { date: formatDate(quotation.validUntil) }) : openFor;
    } else if (quotation.status === 'accepted' || quotation.status === 'declined') {
        title = t(`quotations.callout.${quotation.status}`, { name: quotation.decision.by, time: relativeTime(quotation.decidedAt) });
        detail = quotation.decision.note && `“${quotation.decision.note}”`;
    } else if (quotation.status === 'viewed') {
        title = t('quotations.callout.viewed', { count: quotation.views, time: relativeTime(quotation.lastViewedAt) });
        detail = openFor;
    } else if (quotation.status === 'sent') {
        title = t('quotations.callout.sent', { time: relativeTime(quotation.sentAt) });
        detail = openFor;
    } else if (quotation.status === 'expired') {
        title = t('quotations.callout.expired', { date: formatDate(quotation.validUntil) });
        detail = t('quotations.callout.expiredHint');
    } else {
        title = t('quotations.callout.draft');
        detail = t('quotations.callout.draftHint');
    }

    return (
        <div className={cn('flex items-start gap-3.5 rounded-xl p-4 ring-1 sm:items-center sm:p-5', box)}>
            <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', tile)}>
                <Icon className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
                <p className="font-semibold text-pretty">{title}</p>
                {detail && (
                    <p dir="auto" className="text-[0.875rem] text-pretty text-muted-foreground">
                        {detail}
                    </p>
                )}
            </div>
        </div>
    );
}

function MiniStat({ icon: Icon, label, value }) {
    return (
        <div className="flex flex-col gap-1.5 rounded-xl bg-muted/50 p-3">
            <Icon className="size-4 text-brand-ink" />
            <span className="font-heading text-lg leading-tight font-bold">{value}</span>
            <span className="text-xs text-muted-foreground">{label}</span>
        </div>
    );
}

/**
 * How the reader engaged: opens, time spent reading, the last open, and opens day by day since it was sent.
 */
function EngagementCard({ quotation }) {
    const { t, locale, formatNumber } = useTranslation();
    const relativeTime = useRelativeTime();
    const isAnimated = useMemo(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
    const dayFormat = new Intl.DateTimeFormat(LOCALES[locale].intl, { day: 'numeric', month: 'short', numberingSystem: 'latn' });
    const sentOffset = quotation.sent ?? 0;
    const data = (quotation.viewsByDay ?? []).map((opens, index) => ({ opens, label: dayFormat.format(new Date(`${dayFromToday(sentOffset + index)}T00:00:00`)) }));

    return (
        <SectionCard title={t('quotations.engagement.title')} icon={EyeIcon} description={t('quotations.engagement.description')}>
            {quotation.views === 0 ? (
                <p className="rounded-xl bg-muted/50 px-4 py-6 text-center text-[0.875rem] text-pretty text-muted-foreground">
                    {quotation.status === 'draft' ? t('quotations.engagement.draft') : t('quotations.engagement.none')}
                </p>
            ) : (
                <div className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-2">
                        <MiniStat icon={EyeIcon} label={t('quotations.engagement.opens')} value={formatNumber(quotation.views)} />
                        <MiniStat icon={TimerIcon} label={t('quotations.engagement.reading')} value={t('quotations.engagement.minutes', { count: quotation.readMinutes })} />
                        {/* A whole row, so a phrase like "39 minutes ago" keeps to one line. */}
                        <div className="col-span-2 flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2.5 text-[0.875rem]">
                            <ClockIcon className="size-4 text-brand-ink" />
                            <span className="text-muted-foreground">{t('quotations.engagement.last')}</span>
                            <span className="ms-auto font-semibold">{relativeTime(quotation.lastViewedAt)}</span>
                        </div>
                    </div>
                    {data.length > 1 && (
                        <div className="flex flex-col gap-1.5">
                            <p className="text-xs font-medium text-muted-foreground">{t('quotations.engagement.byDay')}</p>
                            <ChartContainer
                                config={{ opens: { label: t('quotations.engagement.opens'), color: 'var(--chart-1)' } }}
                                dir="ltr"
                                className="aspect-auto h-24 w-full"
                                initialDimension={{ width: 320, height: 96 }}
                            >
                                <AreaChart accessibilityLayer data={data} margin={{ top: 6, left: 4, right: 4, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id="quotation-opens-fill" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="0%" stopColor="var(--color-opens)" stopOpacity={0.3} />
                                            <stop offset="100%" stopColor="var(--color-opens)" stopOpacity={0.02} />
                                        </linearGradient>
                                    </defs>
                                    <XAxis dataKey="label" hide />
                                    <ChartTooltip cursor={{ stroke: 'var(--border)' }} content={<ChartTooltipContent indicator="line" valueFormatter={formatNumber} />} />
                                    <Area
                                        dataKey="opens"
                                        type="monotone"
                                        stroke="var(--color-opens)"
                                        strokeWidth={2}
                                        fill="url(#quotation-opens-fill)"
                                        dot={{ r: 2.5, strokeWidth: 2, stroke: 'var(--card)', fill: 'var(--color-opens)' }}
                                        isAnimationActive={isAnimated}
                                    />
                                </AreaChart>
                            </ChartContainer>
                        </div>
                    )}
                </div>
            )}
        </SectionCard>
    );
}

/**
 * How far a marketing offer reached: the companies it went to, how many opened it, clicked through and said they are interested.
 */
function ReachCard({ quotation }) {
    const { t, formatNumber, formatPercent } = useTranslation();
    const { sent, opened, clicked, interested, segments } = quotation.audience;
    const steps = [
        { key: 'sent', icon: SendIcon, count: sent },
        { key: 'opened', icon: EyeIcon, count: opened },
        { key: 'clicked', icon: MousePointerClickIcon, count: clicked },
        { key: 'interested', icon: SparklesIcon, count: interested },
    ];

    return (
        <SectionCard title={t('quotations.reach.title')} icon={SparklesIcon} iconTone="navy" description={t('quotations.reach.description')}>
            {sent === 0 ? (
                <p className="rounded-xl bg-muted/50 px-4 py-6 text-center text-[0.875rem] text-muted-foreground">{t('quotations.engagement.draft')}</p>
            ) : (
                <ol className="flex flex-col gap-3">
                    {steps.map((step) => {
                        const share = (step.count / sent) * 100;

                        return (
                            <li key={step.key} className="flex flex-col gap-1.5">
                                <div className="flex items-center justify-between gap-3 text-[0.8125rem]">
                                    <span className="flex items-center gap-2 font-medium">
                                        <step.icon className="size-3.5 text-violet-600 dark:text-violet-400" />
                                        {t(`quotations.reach.${step.key}`)}
                                    </span>
                                    <span className="tabular-nums">
                                        <span className="font-semibold">{formatNumber(step.count)}</span>
                                        {step.key !== 'sent' && <span className="ms-1.5 text-muted-foreground">{formatPercent(share)}</span>}
                                    </span>
                                </div>
                                <span className="h-2 overflow-hidden rounded-full bg-muted">
                                    <span className="block h-full rounded-full bg-linear-to-r from-violet-400 to-violet-600 rtl:bg-linear-to-l" style={{ width: `${Math.max(share, 3)}%` }} />
                                </span>
                            </li>
                        );
                    })}
                </ol>
            )}
            <div className="mt-4 flex flex-wrap gap-1.5">
                {segments.map((segment) => (
                    <Badge key={segment} variant="secondary">
                        {segment}
                    </Badge>
                ))}
            </div>
        </SectionCard>
    );
}

/**
 * Everything that happened to the quotation, oldest first, ending with what is still to come.
 */
function TimelineCard({ quotation }) {
    const { t, formatDate } = useTranslation();
    const relativeTime = useRelativeTime();
    const reader = quotation.recipient.contact ?? quotation.recipient.name;
    const events = [{ key: 'created', icon: FilePenIcon, tone: 'bg-muted text-muted-foreground', title: t('quotations.timeline.created', { name: quotation.preparedBy }), when: formatDate(quotation.createdOn) }];

    if (quotation.sentOn) {
        events.push({
            key: 'sent',
            icon: SendIcon,
            tone: 'bg-primary/10 text-primary dark:bg-primary/15 dark:text-brand-ink',
            title:
                quotation.type === 'marketing'
                    ? t('quotations.timeline.sentToMany', { count: quotation.audience.sent })
                    : t('quotations.timeline.sent', { to: quotation.recipient.email ?? quotation.recipient.name }),
            when: formatDate(quotation.sentOn),
        });
    }

    if (quotation.firstViewedAt) {
        events.push({
            key: 'opened',
            icon: EyeIcon,
            tone: 'bg-brand-cyan/12 text-brand-ink',
            title: quotation.type === 'marketing' ? t('quotations.timeline.firstOpenedMany') : t('quotations.timeline.firstOpened', { name: reader }),
            when: relativeTime(quotation.firstViewedAt),
        });
    }

    if (quotation.views > 1 && quotation.lastViewedAt) {
        events.push({
            key: 'reopened',
            icon: EyeIcon,
            tone: 'bg-brand-cyan/12 text-brand-ink',
            title: t('quotations.timeline.reopened', { count: quotation.views }),
            when: relativeTime(quotation.lastViewedAt),
        });
    }

    if (quotation.decidedAt) {
        const isAccepted = quotation.status === 'accepted';

        events.push({
            key: 'decided',
            icon: isAccepted ? CircleCheckIcon : CircleXIcon,
            tone: isAccepted ? 'bg-success/12 text-success' : 'bg-destructive/12 text-destructive',
            title: t(isAccepted ? 'quotations.timeline.accepted' : 'quotations.timeline.declined', { name: quotation.decision.by }),
            when: relativeTime(quotation.decidedAt),
        });
    } else if (quotation.status === 'expired') {
        events.push({ key: 'expired', icon: HourglassIcon, tone: 'bg-warning/12 text-warning', title: t('quotations.timeline.expired'), when: formatDate(quotation.validUntil) });
    } else {
        events.push({ key: 'due', icon: HourglassIcon, tone: 'border border-dashed border-border bg-card text-muted-foreground', title: t('quotations.timeline.due'), when: formatDate(quotation.validUntil), isUpcoming: true });
    }

    return (
        <SectionCard title={t('quotations.timeline.title')} icon={ListChecksIcon} iconTone="green">
            <ol className="flex flex-col">
                {events.map((event, index) => (
                    <li key={event.key} className="relative flex gap-3 pb-5 last:pb-0">
                        {index < events.length - 1 && <span aria-hidden="true" className="absolute start-4 top-9 bottom-1 w-px -translate-x-1/2 bg-border rtl:translate-x-1/2" />}
                        <span className={cn('relative flex size-8 shrink-0 items-center justify-center rounded-full', event.tone)}>
                            <event.icon className="size-4" />
                        </span>
                        <div className="flex min-w-0 flex-col pt-1">
                            <span className={cn('text-[0.875rem] text-pretty', event.isUpcoming ? 'text-muted-foreground' : 'font-medium')}>{event.title}</span>
                            <span className="text-xs text-muted-foreground">{event.when}</span>
                        </div>
                    </li>
                ))}
            </ol>
        </SectionCard>
    );
}

function DetailsCard({ quotation }) {
    const { t, formatDate } = useTranslation();
    const [isCopied, setCopied] = useState(false);
    const link = readerLink(quotation.number);
    const { icon: TypeIcon } = QUOTATION_TYPES[quotation.type];

    const copy = () =>
        navigator.clipboard?.writeText(link).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        });

    return (
        <SectionCard title={t('quotations.details.title')} icon={TypeIcon} iconTone="gold">
            <div className="flex flex-col gap-5">
                <DetailList
                    columns={1}
                    rows={[
                        { label: t('quotations.details.type'), value: t(`quotations.types.${quotation.type}.short`) },
                        { label: t('quotations.details.preparedBy'), value: quotation.preparedBy },
                        { label: quotation.type === 'landlord' ? t('quotations.document.building') : t('quotations.document.property'), value: quotation.property },
                        ...(quotation.type === 'marketing'
                            ? [{ label: t('quotations.details.audience'), value: quotation.audience.segments.join(', ') }]
                            : [
                                  { label: t('quotations.details.contact'), value: quotation.recipient.contact },
                                  { label: t('quotations.details.email'), value: quotation.recipient.email && <span dir="ltr">{quotation.recipient.email}</span> },
                                  { label: t('quotations.details.phone'), value: quotation.recipient.phone && <span dir="ltr">{quotation.recipient.phone}</span> },
                              ]),
                        { label: t('quotations.document.validUntil'), value: formatDate(quotation.validUntil) },
                    ]}
                />
                {quotation.status !== 'draft' && (
                    <div className="flex flex-col gap-1.5">
                        <span className="text-xs text-muted-foreground">{t('quotations.details.link')}</span>
                        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-1 ps-3">
                            <LinkIcon className="size-3.5 shrink-0 text-muted-foreground" />
                            <code dir="ltr" className="min-w-0 flex-1 truncate font-mono text-xs">
                                {link}
                            </code>
                            <Button variant="ghost" size="icon-sm" onClick={copy} aria-label={isCopied ? t('assistant.actions.copied') : t('quotations.details.copyLink')}>
                                {isCopied ? <CheckIcon className="text-success" /> : <CopyIcon />}
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        </SectionCard>
    );
}
