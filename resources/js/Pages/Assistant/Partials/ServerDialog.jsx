import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/hooks/use-translation';
import { deleteKey, makeKey } from '@/lib/scout-chat';
import { usePage } from '@inertiajs/react';
import { CheckIcon, CopyIcon, KeyRoundIcon, PlugZapIcon, ShieldCheckIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { prepares, toolsByArea } from './tools';

function CopyButton({ text, label }) {
    const { t } = useTranslation();
    const [isCopied, setCopied] = useState(false);

    const copy = () =>
        navigator.clipboard?.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        });

    return (
        <Button type="button" variant="outline" size="sm" onClick={copy} aria-label={label} className="shrink-0">
            {isCopied ? <CheckIcon data-icon="inline-start" className="text-success" /> : <CopyIcon data-icon="inline-start" />}
            {isCopied ? t('assistant.actions.copied') : t('assistant.actions.copy')}
        </Button>
    );
}

function Section({ title, hint, children }) {
    return (
        <section className="flex flex-col gap-2.5">
            <h3 className="font-heading text-[0.9375rem] font-semibold">{title}</h3>
            {children}
            {hint && <p className="text-[0.8125rem] text-pretty text-muted-foreground">{hint}</p>}
        </section>
    );
}

/**
 * The keys other AI apps read the company's records with: making one, which
 * is shown this once, and deleting one, which stops it at once.
 */
function Keys({ address, savedKeys }) {
    const { t, formatDate } = useTranslation();
    const [keys, setKeys] = useState(savedKeys);
    const [name, setName] = useState('');
    const [made, setMade] = useState(null);
    const [deletingId, setDeletingId] = useState(null);
    const [isBusy, setBusy] = useState(false);
    const [problem, setProblem] = useState(null);
    const settings = JSON.stringify({ mcpServers: { estatecamp: { type: 'http', url: address, headers: { Authorization: `Bearer ${made}` } } } }, null, 2);

    const run = async (action) => {
        setBusy(true);
        setProblem(null);

        try {
            await action();
        } catch (error) {
            setProblem(error.response?.data?.message ?? t('assistant.problems.failed'));
        } finally {
            setBusy(false);
        }
    };

    const make = (event) => {
        event.preventDefault();
        run(async () => {
            const answer = await makeKey(name.trim());

            setKeys(answer.keys);
            setMade(answer.key);
            setName('');
        });
    };

    const remove = (id) =>
        run(async () => {
            const answer = await deleteKey(id);

            setKeys(answer.keys);
            setDeletingId(null);
            setMade(null);
        });

    return (
        <>
            <Section title={t('assistant.mcp.key')} hint={t('assistant.mcp.keyHint')}>
                {keys.length > 0 && (
                    <ul className="flex flex-col divide-y rounded-xl border">
                        {keys.map((key) => (
                            <li key={key.id} className="flex items-center gap-3 p-3">
                                <KeyRoundIcon className="size-4 shrink-0 text-gold-ink" />
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span dir="auto" className="truncate text-[0.875rem] font-medium">
                                        {key.name}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                        {key.hasExpired ? t('assistant.mcp.keyExpired') : t('assistant.mcp.keyUntil', { name: key.madeBy ?? '', date: formatDate(key.expiresAt.slice(0, 10)) })}
                                        {' · '}
                                        {key.lastUsedAt ? t('assistant.mcp.keyUsed', { date: formatDate(key.lastUsedAt.slice(0, 10)) }) : t('assistant.mcp.keyUnused')}
                                    </span>
                                </span>
                                {deletingId === key.id ? (
                                    <Button type="button" variant="destructive" size="sm" disabled={isBusy} onClick={() => remove(key.id)}>
                                        {t('assistant.mcp.keyStop')}
                                    </Button>
                                ) : (
                                    <Button type="button" variant="ghost" size="icon-sm" aria-label={t('assistant.mcp.keyDelete', { name: key.name })} onClick={() => setDeletingId(key.id)}>
                                        <Trash2Icon />
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
                <form onSubmit={make} className="flex items-center gap-2">
                    <Input
                        value={name}
                        maxLength={60}
                        onChange={(event) => setName(event.target.value)}
                        aria-label={t('assistant.mcp.keyName')}
                        placeholder={t('assistant.mcp.keyName')}
                        className="min-w-0 flex-1"
                    />
                    <Button type="submit" variant="outline" disabled={isBusy || name.trim() === ''}>
                        {isBusy ? <Spinner data-icon="inline-start" /> : <KeyRoundIcon data-icon="inline-start" />}
                        {t('assistant.mcp.newKey')}
                    </Button>
                </form>
                {problem && (
                    <p role="alert" className="text-sm text-destructive">
                        {problem}
                    </p>
                )}
            </Section>

            {made && (
                <Section title={t('assistant.mcp.keyMade')} hint={t('assistant.mcp.connectHint')}>
                    <div className="flex items-center gap-2 rounded-xl border border-success/30 bg-success/[0.06] p-1.5 ps-3.5">
                        <code dir="ltr" className="min-w-0 flex-1 font-mono text-[0.8125rem] break-all">
                            {made}
                        </code>
                        <CopyButton text={made} label={t('assistant.mcp.copyKey')} />
                    </div>
                    <div className="relative">
                        <pre dir="ltr" className="overflow-x-auto rounded-xl bg-[#070b24] p-4 pt-12 font-mono text-[0.8125rem] leading-relaxed text-[#cfe9f7] ring-1 ring-white/5">
                            {settings}
                        </pre>
                        <div className="absolute end-2 top-2">
                            <CopyButton text={settings} label={t('assistant.mcp.copyConfig')} />
                        </div>
                    </div>
                </Section>
            )}
        </>
    );
}

/**
 * The company's own MCP server, which Scout works through: every tool the
 * user has on it, marked as reading records or filling in a form, and for a
 * super admin its address and the keys that let another AI app read from it.
 */
export default function ServerDialog({ open, onOpenChange, tools, server }) {
    const { t } = useTranslation();
    const { company } = usePage().props.auth;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90svh] gap-0 overflow-y-auto p-0 sm:max-w-2xl [&>[data-slot=dialog-close]]:text-white [&>[data-slot=dialog-close]]:hover:bg-white/10">
                <div className="relative isolate overflow-hidden bg-brand-navy px-6 pt-6 pb-5 text-white">
                    <div aria-hidden="true" className="pointer-events-none absolute -end-20 -top-28 -z-10 size-72 rounded-full bg-brand-cyan/30 blur-3xl" />
                    <div aria-hidden="true" className="pointer-events-none absolute -start-16 -bottom-28 -z-10 size-56 rounded-full bg-gold/15 blur-3xl" />
                    <div className="flex items-start gap-3.5 pe-8">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/10 inset-ring inset-ring-white/15">
                            <PlugZapIcon className="size-5 text-brand-cyan" />
                        </span>
                        <div className="flex min-w-0 flex-col gap-1">
                            <DialogTitle className="font-heading text-lg font-bold text-white">{t('assistant.mcp.title')}</DialogTitle>
                            <DialogDescription className="text-[0.875rem] text-white/70">{t('assistant.mcp.description', { company: company?.name ?? '' })}</DialogDescription>
                        </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2 text-[0.8125rem]">
                        <span className="flex h-7 items-center rounded-full bg-white/10 px-3 text-white/85 inset-ring inset-ring-white/12">{t('assistant.mcp.toolCount', { count: tools.length })}</span>
                    </div>
                </div>

                <div className="flex min-w-0 flex-col gap-7 p-6">
                    <Section title={t('assistant.mcp.tools')}>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1.5">
                                <Badge variant="info">{t('assistant.mcp.read')}</Badge>
                                {t('assistant.mcp.readHint')}
                            </span>
                            <span className="flex items-center gap-1.5">
                                <Badge variant="warning">{t('assistant.mcp.write')}</Badge>
                                {t('assistant.mcp.writeHint')}
                            </span>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            {toolsByArea(tools).map((group) => (
                                <div key={group.area} className="flex flex-col gap-2.5 rounded-xl border bg-card p-3.5">
                                    <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{t(`assistant.mcp.areas.${group.area}`)}</p>
                                    <ul className="flex flex-col gap-2.5">
                                        {group.tools.map((tool) => (
                                            <li key={tool} className="flex items-start justify-between gap-3">
                                                <span className="flex min-w-0 flex-col">
                                                    <code dir="ltr" className="truncate font-mono text-[0.8125rem] font-medium rtl:text-end">
                                                        {tool}
                                                    </code>
                                                    <span className="text-xs text-muted-foreground">{t(`assistant.mcp.toolInfo.${tool}`)}</span>
                                                </span>
                                                <Badge variant={prepares(tool) ? 'warning' : 'info'} className="mt-0.5">
                                                    {t(prepares(tool) ? 'assistant.mcp.write' : 'assistant.mcp.read')}
                                                </Badge>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    </Section>

                    <p className="flex items-start gap-2.5 rounded-xl bg-success/[0.07] p-3.5 text-[0.875rem] text-pretty ring-1 ring-success/15">
                        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-success" />
                        {t('assistant.mcp.safety')}
                    </p>

                    {server.keys && (
                        <>
                            <Section title={t('assistant.mcp.connect')} hint={t('assistant.mcp.addressHint', { company: company?.name ?? '', count: server.readTools.length })}>
                                <div className="flex items-center gap-2 rounded-xl border bg-muted/50 p-1.5 ps-3.5">
                                    <code dir="ltr" className="min-w-0 flex-1 truncate font-mono text-[0.8125rem]">
                                        {server.address}
                                    </code>
                                    <CopyButton text={server.address} label={t('assistant.mcp.copyAddress')} />
                                </div>
                            </Section>
                            <Keys address={server.address} savedKeys={server.keys} />
                        </>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
