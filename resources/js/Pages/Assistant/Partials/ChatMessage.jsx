import ScoutMark from '@/Components/ScoutMark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import {
    ArrowUpRightIcon,
    Building2Icon,
    CheckIcon,
    ChevronDownIcon,
    CircleCheckIcon,
    CopyIcon,
    FileSignatureIcon,
    PlugZapIcon,
    ShieldCheckIcon,
    ThumbsDownIcon,
    ThumbsUpIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';

const RECORD_ICONS = { contract: FileSignatureIcon, property: Building2Icon };

const PILL_TONES = {
    success: 'bg-success/10 text-success inset-ring-success/20',
    warning: 'bg-warning/10 text-warning inset-ring-warning/20',
    muted: 'bg-muted text-muted-foreground inset-ring-foreground/10',
};

/**
 * Text with **bold** runs, as Scout writes it.
 */
export function RichText({ text, className }) {
    return (
        <p dir="auto" className={cn('text-[0.9375rem] leading-7 text-pretty', className)}>
            {text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
                part.startsWith('**') ? (
                    <strong key={index} className="font-semibold text-foreground">
                        {part.slice(2, -2)}
                    </strong>
                ) : (
                    part
                ),
            )}
        </p>
    );
}

/** The plain words of a message, for copying. */
const plainText = (message) =>
    (message.blocks ?? [])
        .flatMap((block) => (block.type === 'text' ? [block.text] : block.type === 'list' ? block.items : []))
        .join('\n\n')
        .replaceAll('**', '');

export function UserMessage({ text }) {
    return (
        <div className="flex justify-end">
            <p
                dir="auto"
                className="max-w-[85%] rounded-3xl rounded-ee-lg bg-[color-mix(in_oklab,var(--color-brand-cyan)_11%,var(--card))] px-4.5 py-3 text-[0.9375rem] leading-relaxed whitespace-pre-wrap ring-1 ring-brand-cyan/15"
            >
                {text}
            </p>
        </div>
    );
}

/**
 * One of Scout's answers: the MCP tools it called, what it found, buttons
 * to copy or rate it, and (on the latest answer) questions to ask next.
 */
export function AssistantMessage({ message, isLatest, onFollowUp }) {
    const { t } = useTranslation();

    return (
        <article aria-label={t('assistant.name')} className="flex gap-3.5 sm:gap-4">
            <ScoutMark className="mt-0.5 size-8 rounded-lg" />
            <div className="flex min-w-0 flex-1 flex-col gap-4">
                {message.tools && <ToolCalls tools={message.tools} />}

                {message.blocks.map((block, index) => (
                    <Block key={index} block={block} />
                ))}

                <MessageActions message={message} />

                {isLatest && message.followUps && (
                    <div className="flex flex-wrap gap-2">
                        {message.followUps.map((followUp) => (
                            <button
                                key={followUp}
                                type="button"
                                onClick={() => onFollowUp(followUp)}
                                className="flex h-9 items-center gap-1.5 rounded-full border bg-card px-3.5 text-[0.875rem] font-medium shadow-xs transition-colors outline-none hover:border-brand-cyan/40 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                            >
                                {followUp}
                                <ArrowUpRightIcon className="size-3.5 text-brand-ink rtl:-scale-x-100" />
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </article>
    );
}

/**
 * While Scout works: its mark, a line of what it is doing and the shape of an answer.
 */
export function ThinkingMessage() {
    const { t } = useTranslation();

    return (
        <div role="status" className="flex gap-3.5 sm:gap-4">
            <ScoutMark className="mt-0.5 size-8 rounded-lg motion-safe:animate-pulse" />
            <div className="flex min-w-0 flex-1 flex-col gap-3 pt-1">
                <p className="flex items-center gap-2 text-[0.875rem] font-medium text-brand-ink">
                    <PlugZapIcon className="size-4" />
                    {t('assistant.thinking')}
                </p>
                <div className="flex flex-col gap-2" aria-hidden="true">
                    <span className="h-3 w-11/12 rounded-full bg-muted motion-safe:animate-pulse" />
                    <span className="h-3 w-3/4 rounded-full bg-muted motion-safe:animate-pulse" />
                    <span className="h-3 w-1/2 rounded-full bg-muted motion-safe:animate-pulse" />
                </div>
            </div>
        </div>
    );
}

/**
 * The tools Scout called through the MCP server, folded into one line that opens to list them.
 */
function ToolCalls({ tools }) {
    const { t } = useTranslation();
    const seconds = (tools.reduce((total, tool) => total + tool.ms, 0) / 1000).toFixed(1);

    return (
        <Collapsible className="w-fit max-w-full overflow-hidden rounded-xl border bg-muted/40">
            <CollapsibleTrigger className="group/tools flex min-h-9 w-full items-center gap-2 px-3 py-1.5 text-start text-[0.8125rem] text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-success/12 text-success">
                    <CheckIcon className="size-3.5" />
                </span>
                {t('assistant.tools.used', { count: tools.length, seconds })}
                <ChevronDownIcon className="size-3.5 shrink-0 transition-transform duration-200 group-data-[panel-open]/tools:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 [&[hidden]:not([hidden='until-found'])]:hidden">
                <ol className="flex flex-col gap-2.5 border-t px-3 py-3">
                    {tools.map((tool) => (
                        <li key={`${tool.name}-${tool.summary}`} className="flex items-start gap-2.5">
                            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-brand-cyan/12 text-brand-ink">
                                <PlugZapIcon className="size-3.5" />
                            </span>
                            <span className="flex min-w-0 flex-col">
                                <span className="text-[0.8125rem] text-foreground">{tool.summary}</span>
                                <span dir="ltr" className="font-mono text-xs text-muted-foreground rtl:text-end">
                                    {tool.name} · {(tool.ms / 1000).toFixed(1)}s
                                </span>
                            </span>
                        </li>
                    ))}
                </ol>
            </CollapsibleContent>
        </Collapsible>
    );
}

function Block({ block }) {
    switch (block.type) {
        case 'stats':
            return <StatsBlock items={block.items} />;
        case 'table':
            return <TableBlock columns={block.columns} rows={block.rows} />;
        case 'chart':
            return <ChartBlock {...block} />;
        case 'list':
            return (
                <ul className="flex flex-col gap-2 ps-1">
                    {block.items.map((item) => (
                        <li key={item} className="flex gap-3">
                            <span aria-hidden="true" className="mt-[0.7rem] size-1.5 shrink-0 rounded-full bg-brand-cyan" />
                            <RichText text={item} />
                        </li>
                    ))}
                </ul>
            );
        case 'record':
            return <RecordBlock record={block} />;
        default:
            return <RichText text={block.text} className="text-foreground/90" />;
    }
}

function StatsBlock({ items }) {
    return (
        <dl className="grid gap-2.5 sm:grid-cols-3">
            {items.map((item, index) => (
                <div key={item.label} className="flex flex-col gap-1 rounded-2xl border bg-card px-4 py-3 shadow-(--card-shadow)">
                    <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
                    <dd className={cn('font-heading text-xl font-bold tracking-tight', index === 1 && 'text-brand-ink')}>{item.value}</dd>
                </div>
            ))}
        </dl>
    );
}

function TableBlock({ columns, rows }) {
    return (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-(--card-shadow)">
            <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-[0.875rem]">
                    <thead className="bg-[color-mix(in_oklab,var(--color-brand-cyan)_6%,var(--card))]">
                        <tr>
                            {columns.map((column) => (
                                <th
                                    key={column.key}
                                    scope="col"
                                    className={cn('px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap text-muted-foreground', column.align === 'end' ? 'text-end' : 'text-start')}
                                >
                                    {column.label}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {rows.map((row, index) => (
                            <tr key={index} className="transition-colors hover:bg-muted/40">
                                {columns.map((column, columnIndex) => {
                                    const value = row[column.key];

                                    return (
                                        <td
                                            key={column.key}
                                            className={cn(
                                                'px-3.5 py-3 whitespace-nowrap',
                                                column.align === 'end' && 'text-end tabular-nums',
                                                columnIndex === 0 && 'font-medium',
                                            )}
                                        >
                                            {typeof value === 'object' ? (
                                                <span className={cn('inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium inset-ring', PILL_TONES[value.tone])}>
                                                    {value.label}
                                                </span>
                                            ) : (
                                                value
                                            )}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function ChartBlock({ title, series, data }) {
    const { dir, isRtl, formatNumber } = useTranslation();
    const isAnimated = useMemo(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
    const config = Object.fromEntries(series.map((line) => [line.key, { label: line.label, color: line.color }]));

    return (
        <figure className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-(--card-shadow) sm:p-5">
            <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <span className="text-[0.875rem] font-semibold">{title}</span>
                <span className="flex items-center gap-4 text-xs text-muted-foreground">
                    {series.map((line) => (
                        <span key={line.key} className="flex items-center gap-1.5">
                            <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: line.color }} />
                            {line.label}
                        </span>
                    ))}
                </span>
            </figcaption>
            <ChartContainer config={config} dir="ltr" className="aspect-auto h-52 w-full" initialDimension={{ width: 600, height: 208 }}>
                <AreaChart accessibilityLayer data={data} margin={{ top: 8, left: 0, right: 4, bottom: 0 }}>
                    <defs>
                        {series.map((line) => (
                            <linearGradient key={line.key} id={`scout-chart-${line.key}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={`var(--color-${line.key})`} stopOpacity={0.28} />
                                <stop offset="100%" stopColor={`var(--color-${line.key})`} stopOpacity={0.02} />
                            </linearGradient>
                        ))}
                    </defs>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="label" reversed={isRtl} tickLine={false} axisLine={false} tickMargin={8} />
                    <YAxis orientation={isRtl ? 'right' : 'left'} tickLine={false} axisLine={false} width={40} domain={['auto', 'auto']} tickFormatter={formatNumber} />
                    <ChartTooltip cursor={{ stroke: 'var(--border)', strokeWidth: 1 }} content={<ChartTooltipContent dir={dir} indicator="line" valueFormatter={formatNumber} />} />
                    {series.map((line, index) => (
                        <Area
                            key={line.key}
                            dataKey={line.key}
                            type="monotone"
                            stroke={`var(--color-${line.key})`}
                            strokeWidth={index === series.length - 1 ? 2.5 : 2}
                            strokeDasharray={index === series.length - 1 ? undefined : '5 4'}
                            fill={`url(#scout-chart-${line.key})`}
                            dot={index === series.length - 1 ? { r: 3, strokeWidth: 2, stroke: 'var(--card)', fill: `var(--color-${line.key})` } : false}
                            activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--card)' }}
                            isAnimationActive={isAnimated}
                        />
                    ))}
                </AreaChart>
            </ChartContainer>
        </figure>
    );
}

/**
 * A record Scout prepared or saved. One waiting for the user's OK offers to
 * save it; Scout never changes records without that.
 */
function RecordBlock({ record }) {
    const { t } = useTranslation();
    const [state, setState] = useState(record.state);
    const Icon = RECORD_ICONS[record.kind];

    if (state === 'saved') {
        return (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-success/25 bg-success/[0.06] p-3.5 sm:flex-nowrap">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success">
                    <CircleCheckIcon className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{record.title}</span>
                    <span className="truncate text-[0.8125rem] text-muted-foreground">{record.subtitle}</span>
                </div>
                {record.link && (
                    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route(record.link.routeName)} />}>
                        {record.link.label}
                        <ArrowUpRightIcon data-icon="inline-end" className="rtl:-scale-x-100" />
                    </Button>
                )}
            </div>
        );
    }

    return (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-(--card-shadow)">
            <div className="flex items-start gap-3 border-b p-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-cyan/12 text-brand-ink">
                    <Icon className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                    <span className="font-heading font-semibold">{record.title}</span>
                    <span className="text-[0.8125rem] text-muted-foreground">{record.subtitle}</span>
                </div>
                <Badge variant={state === 'pending' ? 'warning' : 'success'} className="shrink-0">
                    {state === 'pending' ? t('assistant.record.waiting') : t('assistant.record.approved')}
                </Badge>
            </div>
            <dl className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-2">
                {record.fields.map(([label, value]) => (
                    <div key={label} className="flex flex-col gap-0.5">
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="text-[0.875rem] font-medium">{value}</dd>
                    </div>
                ))}
            </dl>
            {state === 'pending' ? (
                <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-4 py-3">
                    <Button size="sm" onClick={() => setState('approved')}>
                        <CheckIcon data-icon="inline-start" />
                        {t('assistant.record.approve')}
                    </Button>
                    <Button size="sm" variant="outline">
                        {t('assistant.record.change')}
                    </Button>
                    <span className="ms-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                        <ShieldCheckIcon className="size-3.5 text-success" />
                        {t('assistant.record.notSaved')}
                    </span>
                </div>
            ) : (
                <p className="flex items-center gap-1.5 border-t bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
                    <ShieldCheckIcon className="size-3.5 text-success" />
                    {t('assistant.record.approvedHint')}
                </p>
            )}
        </div>
    );
}

function MessageActions({ message }) {
    const { t } = useTranslation();
    const [isCopied, setCopied] = useState(false);
    const [rating, setRating] = useState(null);

    const copy = () => {
        navigator.clipboard?.writeText(plainText(message)).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        });
    };

    const rate = (value) => setRating((current) => (current === value ? null : value));

    return (
        <div className="-ms-2 flex items-center gap-0.5 text-muted-foreground">
            <Button variant="ghost" size="icon-sm" onClick={copy} aria-label={isCopied ? t('assistant.actions.copied') : t('assistant.actions.copy')}>
                {isCopied ? <CheckIcon className="text-success" /> : <CopyIcon />}
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => rate('up')} aria-pressed={rating === 'up'} aria-label={t('assistant.actions.good')} className="aria-pressed:text-success">
                <ThumbsUpIcon />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => rate('down')} aria-pressed={rating === 'down'} aria-label={t('assistant.actions.bad')} className="aria-pressed:text-destructive">
                <ThumbsDownIcon />
            </Button>
            {message.isPreview && (
                <Badge variant="warning" className="ms-2">
                    {t('assistant.preview')}
                </Badge>
            )}
        </div>
    );
}
