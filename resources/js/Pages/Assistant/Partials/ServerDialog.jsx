import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { usePage } from '@inertiajs/react';
import { CheckIcon, CopyIcon, KeyRoundIcon, PlugZapIcon, RefreshCwIcon, ShieldCheckIcon } from 'lucide-react';
import { useState } from 'react';
import { MCP_TOOLS } from './sample-chats';

const SAMPLE_KEY = 'ec_live_••••••••••••••••3f9a';

/** A company's address on the MCP server, from its short name. */
const serverAddress = (company) =>
    `https://mcp.estatecamp.com/${(company?.short_name ?? company?.name ?? 'company')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')}`;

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
 * The company's own MCP server, which Scout works through: its address and
 * key, how to connect another AI app to it, and every tool it offers,
 * marked as reading or changing records. A preview until the server is live.
 */
export default function ServerDialog({ open, onOpenChange }) {
    const { t } = useTranslation();
    const { company } = usePage().props.auth;
    const address = serverAddress(company);
    const toolCount = MCP_TOOLS.reduce((total, group) => total + group.tools.length, 0);
    const config = JSON.stringify({ mcpServers: { estatecamp: { url: address, headers: { Authorization: `Bearer ${SAMPLE_KEY}` } } } }, null, 2);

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
                        <span className="flex h-7 items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 font-medium text-emerald-300 inset-ring inset-ring-emerald-300/25">
                            <span aria-hidden="true" className="size-2 rounded-full bg-emerald-400" />
                            {t('assistant.mcp.connected')}
                        </span>
                        <span className="flex h-7 items-center rounded-full bg-white/10 px-3 text-white/85 inset-ring inset-ring-white/12">{t('assistant.mcp.toolCount', { count: toolCount })}</span>
                        <span className="flex h-7 items-center rounded-full bg-gold/15 px-3 font-medium text-brand-sun inset-ring inset-ring-gold/30">{t('assistant.preview')}</span>
                    </div>
                </div>

                <div className="flex flex-col gap-7 p-6">
                    <Section title={t('assistant.mcp.address')} hint={t('assistant.mcp.addressHint', { company: company?.name ?? '' })}>
                        <div className="flex items-center gap-2 rounded-xl border bg-muted/50 p-1.5 ps-3.5">
                            <code dir="ltr" className="min-w-0 flex-1 truncate font-mono text-[0.8125rem]">
                                {address}
                            </code>
                            <CopyButton text={address} label={t('assistant.mcp.copyAddress')} />
                        </div>
                    </Section>

                    <Section title={t('assistant.mcp.key')} hint={t('assistant.mcp.keyHint')}>
                        <div className="flex items-center gap-2 rounded-xl border bg-muted/50 p-1.5 ps-3.5">
                            <KeyRoundIcon className="size-4 shrink-0 text-gold-ink" />
                            <code dir="ltr" className="min-w-0 flex-1 truncate font-mono text-[0.8125rem]">
                                {SAMPLE_KEY}
                            </code>
                            <Button type="button" variant="outline" size="sm" className="shrink-0">
                                <RefreshCwIcon data-icon="inline-start" />
                                {t('assistant.mcp.newKey')}
                            </Button>
                        </div>
                    </Section>

                    <Section title={t('assistant.mcp.connect')} hint={t('assistant.mcp.connectHint')}>
                        <div className="relative">
                            <pre dir="ltr" className="overflow-x-auto rounded-xl bg-[#070b24] p-4 font-mono text-[0.8125rem] leading-relaxed text-[#cfe9f7] ring-1 ring-white/5">
                                {config}
                            </pre>
                            <div className="absolute end-2 top-2">
                                <CopyButton text={config} label={t('assistant.mcp.copyConfig')} />
                            </div>
                        </div>
                    </Section>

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
                            {MCP_TOOLS.map((group) => (
                                <div key={group.area} className="flex flex-col gap-2.5 rounded-xl border bg-card p-3.5">
                                    <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{t(`assistant.mcp.areas.${group.area}`)}</p>
                                    <ul className="flex flex-col gap-2.5">
                                        {group.tools.map((tool) => (
                                            <li key={tool.name} className="flex items-start justify-between gap-3">
                                                <span className="flex min-w-0 flex-col">
                                                    <code dir="ltr" className="truncate font-mono text-[0.8125rem] font-medium rtl:text-end">
                                                        {tool.name}
                                                    </code>
                                                    <span className="text-xs text-muted-foreground">{t(['assistant', 'mcp', 'toolInfo', tool.name])}</span>
                                                </span>
                                                <Badge variant={tool.access === 'write' ? 'warning' : 'info'} className="mt-0.5">
                                                    {t(`assistant.mcp.${tool.access}`)}
                                                </Badge>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    </Section>

                    <p className={cn('flex items-start gap-2.5 rounded-xl bg-success/[0.07] p-3.5 text-[0.875rem] text-pretty ring-1 ring-success/15')}>
                        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-success" />
                        {t('assistant.mcp.safety')}
                    </p>
                </div>
            </DialogContent>
        </Dialog>
    );
}
