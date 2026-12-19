import ScoutMark from '@/Components/ScoutMark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useTranslation } from '@/hooks/use-translation';
import { ArrowUpRightIcon, CheckIcon, ChevronDownIcon, CircleAlertIcon, CopyIcon, FileSignatureIcon, FileTextIcon, PlugZapIcon, RotateCcwIcon, ShieldCheckIcon, ThumbsDownIcon, ThumbsUpIcon } from 'lucide-react';
import { useState } from 'react';
import Markdown, { plainText } from './Markdown';
import { prepares } from './tools';

const DRAFT_ICONS = { contract: FileSignatureIcon, quotation: FileTextIcon };

export function UserMessage({ text }) {
    return (
        <div className="flex justify-end">
            <p
                dir="auto"
                className="max-w-[85%] rounded-3xl rounded-ee-lg bg-[color-mix(in_oklab,var(--color-brand-cyan)_11%,var(--card))] px-4.5 py-3 text-[0.9375rem] leading-relaxed break-words whitespace-pre-wrap ring-1 ring-brand-cyan/15"
            >
                {text}
            </p>
        </div>
    );
}

/** Scout's side of the conversation: its mark, and what it says beside it. */
function ScoutSays({ children, isWorking = false, ...props }) {
    return (
        <article className="flex gap-3.5 sm:gap-4" {...props}>
            <ScoutMark className={isWorking ? 'mt-0.5 size-8 rounded-lg motion-safe:animate-pulse' : 'mt-0.5 size-8 rounded-lg'} />
            <div className="flex min-w-0 flex-1 flex-col gap-4">{children}</div>
        </article>
    );
}

/**
 * One of Scout's answers: the MCP tools it used, what it found, any form it
 * filled in, and buttons to copy or rate it.
 */
export function AssistantMessage({ message, onRate }) {
    const { t } = useTranslation();
    const { text, tools, drafts } = message;

    return (
        <ScoutSays aria-label={t('assistant.name')}>
            {tools.length > 0 && <ToolCalls tools={tools} />}
            {text !== '' && <Markdown text={text} />}
            {drafts.map((draft) => (
                <DraftCard key={draft.id} draft={draft} />
            ))}
            {message.isCutShort ? (
                <Problem text={t('assistant.problems.cutShort')} />
            ) : (
                text === '' && drafts.length === 0 && <Problem text={t('assistant.problems.empty')} />
            )}
            {text !== '' && <MessageActions message={message} onRate={onRate} />}
        </ScoutSays>
    );
}

/**
 * The answer being written: the tools as they are used and the words as
 * they come, or what Scout is doing until there are any.
 */
export function WorkingMessage({ text, tools }) {
    const { t } = useTranslation();

    return (
        <ScoutSays isWorking aria-busy="true">
            {tools.length > 0 && text !== '' && <ToolCalls tools={tools} />}
            {text === '' ? (
                <div role="status" className="flex flex-col gap-3 pt-1">
                    <p className="flex items-center gap-2 text-[0.875rem] font-medium text-brand-ink">
                        <PlugZapIcon className="size-4" />
                        {t(tools.some(prepares) ? 'assistant.preparing' : 'assistant.thinking')}
                    </p>
                    <div className="flex flex-col gap-2" aria-hidden="true">
                        <span className="h-3 w-11/12 rounded-full bg-muted motion-safe:animate-pulse" />
                        <span className="h-3 w-3/4 rounded-full bg-muted motion-safe:animate-pulse" />
                        <span className="h-3 w-1/2 rounded-full bg-muted motion-safe:animate-pulse" />
                    </div>
                </div>
            ) : (
                <Markdown text={text} />
            )}
        </ScoutSays>
    );
}

/** No answer came: why, and asking again. */
export function FailedMessage({ reason, told, onRetry }) {
    const { t } = useTranslation();

    return (
        <ScoutSays role="alert">
            <Problem text={told ?? t(`assistant.problems.${reason}`)} />
            {!told && (
                <Button
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={reason === 'signedOut' ? () => window.location.reload() : onRetry}
                >
                    <RotateCcwIcon data-icon="inline-start" />
                    {t(reason === 'signedOut' ? 'assistant.problems.signIn' : 'assistant.problems.retry')}
                </Button>
            )}
        </ScoutSays>
    );
}

function Problem({ text }) {
    return (
        <p dir="auto" className="flex items-start gap-2.5 rounded-xl bg-warning/10 px-3.5 py-3 text-[0.875rem] text-pretty ring-1 ring-warning/20">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
            {text}
        </p>
    );
}

/**
 * The tools Scout used through the MCP server, folded into one line that opens to list them.
 */
function ToolCalls({ tools }) {
    const { t, tOr } = useTranslation();
    const names = [...new Set(tools)];

    return (
        <Collapsible className="w-fit max-w-full overflow-hidden rounded-xl border bg-muted/40">
            <CollapsibleTrigger className="group/tools flex min-h-9 w-full items-center gap-2 px-3 py-1.5 text-start text-[0.8125rem] text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-success/12 text-success">
                    <CheckIcon className="size-3.5" />
                </span>
                {t('assistant.tools.used', { count: names.length })}
                <ChevronDownIcon className="size-3.5 shrink-0 transition-transform duration-200 group-data-[panel-open]/tools:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 [&[hidden]:not([hidden='until-found'])]:hidden">
                <ol className="flex flex-col gap-2.5 border-t px-3 py-3">
                    {names.map((name) => (
                        <li key={name} className="flex items-start gap-2.5">
                            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-brand-cyan/12 text-brand-ink">
                                <PlugZapIcon className="size-3.5" />
                            </span>
                            <span className="flex min-w-0 flex-col">
                                <span className="text-[0.8125rem] text-foreground">{tOr(`assistant.mcp.toolInfo.${name}`, name)}</span>
                                <span dir="ltr" className="font-mono text-xs text-muted-foreground rtl:text-end">
                                    {name}
                                </span>
                            </span>
                        </li>
                    ))}
                </ol>
            </CollapsibleContent>
        </Collapsible>
    );
}

/**
 * A quotation or contract Scout filled in. Its button opens the app's own
 * form with everything written in; only saving there makes the record.
 */
function DraftCard({ draft }) {
    const { t } = useTranslation();
    const Icon = DRAFT_ICONS[draft.kind];

    return (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-(--card-shadow)">
            <div className="flex items-start gap-3 border-b p-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-cyan/12 text-brand-ink">
                    <Icon className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                    <span className="text-xs font-medium text-muted-foreground">{t(`assistant.draft.kinds.${draft.kind}`)}</span>
                    <span dir="auto" className="font-heading font-semibold">
                        {draft.title}
                    </span>
                    <span dir="auto" className="text-[0.8125rem] text-muted-foreground">
                        {draft.for}
                    </span>
                </div>
                <Badge variant="warning" className="shrink-0">
                    {t('assistant.draft.waiting')}
                </Badge>
            </div>
            <dl className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-2">
                {draft.fields.map(({ key, label, value }) => (
                    <div key={key ?? label} className="flex min-w-0 flex-col gap-0.5">
                        <dt className="text-xs text-muted-foreground">{key ? t(`assistant.draft.fields.${key}`) : label}</dt>
                        <dd dir="auto" className="text-[0.875rem] font-medium break-words">
                            {value}
                        </dd>
                    </div>
                ))}
            </dl>
            {draft.missing.length > 0 && (
                <p className="border-t px-4 py-2.5 text-[0.8125rem] text-muted-foreground">
                    {t('assistant.draft.missing')} <span className="font-medium text-foreground">{draft.missing.join(', ')}</span>
                </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-muted/40 px-4 py-3">
                <Button size="sm" nativeButton={false} render={<a href={draft.page} target="_blank" rel="noopener" />}>
                    {t('assistant.draft.open')}
                    <ArrowUpRightIcon data-icon="inline-end" className="rtl:-scale-x-100" />
                </Button>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ShieldCheckIcon className="size-3.5 text-success" />
                    {t('assistant.draft.notSaved')}
                </span>
            </div>
        </div>
    );
}

function MessageActions({ message, onRate }) {
    const { t } = useTranslation();
    const [isCopied, setCopied] = useState(false);

    const copy = () => {
        navigator.clipboard?.writeText(plainText(message.text)).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        });
    };

    const rate = (rating) => onRate(message.id, message.rating === rating ? null : rating);

    return (
        <div className="-ms-2 flex items-center gap-0.5 text-muted-foreground">
            <Button variant="ghost" size="icon-sm" onClick={copy} aria-label={isCopied ? t('assistant.actions.copied') : t('assistant.actions.copy')}>
                {isCopied ? <CheckIcon className="text-success" /> : <CopyIcon />}
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => rate('good')} aria-pressed={message.rating === 'good'} aria-label={t('assistant.actions.good')} className="aria-pressed:text-success">
                <ThumbsUpIcon />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => rate('bad')} aria-pressed={message.rating === 'bad'} aria-label={t('assistant.actions.bad')} className="aria-pressed:text-destructive">
                <ThumbsDownIcon />
            </Button>
        </div>
    );
}
