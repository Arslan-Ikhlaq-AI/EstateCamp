import ScoutLink from '@/Components/ScoutLink';
import ScoutMark from '@/Components/ScoutMark';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { ArrowUpIcon, ArrowUpRightIcon, PlugZapIcon } from 'lucide-react';

/** Each suggestion opens the Scout chat that answers it. */
const SUGGESTIONS = [
    { key: 'expiring', chat: 'expiring' },
    { key: 'collections', chat: 'collections' },
    { key: 'emptyRooms', chat: 'empty-rooms' },
];

/**
 * The way into Scout, the AI assistant, from the dashboard: what it does, a
 * box that opens it to write a question, and three questions to start with.
 * Each opens Scout in a tab of its own, leaving the dashboard as it was.
 */
export default function ScoutCard({ company }) {
    const { t } = useTranslation();
    const can = useCan();

    if (!can('assistant.view')) {
        return null;
    }

    return (
        <section
            aria-labelledby="scout-card-title"
            className="flex flex-col gap-4 rounded-2xl bg-card p-5 text-card-foreground shadow-(--elevated-shadow) ring-1 ring-slate-900/[0.06]"
        >
            <div className="flex items-start gap-3">
                <ScoutMark className="size-10 rounded-xl" />
                <div className="flex min-w-0 flex-col gap-0.5">
                    <h2 id="scout-card-title" className="flex items-center gap-2 font-heading text-[1.0625rem] font-extrabold tracking-[-0.02em] text-heading">
                        {t('assistant.card.title')}
                        <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-amber-700 uppercase ring-1 ring-amber-200/70 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/20">
                            {t('assistant.ai')}
                        </span>
                    </h2>
                    <p className="text-[0.875rem] text-pretty text-muted-foreground">{t('assistant.card.description')}</p>
                </div>
            </div>

            <ScoutLink className="group/ask flex h-11 items-center gap-3 rounded-full bg-white ps-4 pe-1.5 text-[0.875rem] text-slate-500 shadow-[0_1px_2px_rgb(11_26_92/0.06)] ring-1 ring-brand-blue/20 transition-[box-shadow] outline-none hover:shadow-[0_8px_20px_-12px_rgb(30_64_175/0.4)] hover:ring-brand-blue/40 focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-white/5 dark:text-muted-foreground">
                <span className="min-w-0 flex-1 truncate">{t('assistant.card.placeholder', { company: company.name })}</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white shadow-md shadow-brand-royal/30 transition-transform group-hover/ask:-translate-y-px">
                    <ArrowUpIcon className="size-4" />
                </span>
            </ScoutLink>

            <div className="flex flex-col gap-2">
                <p className="text-xs font-bold tracking-[0.14em] text-brand-royal/80 uppercase dark:text-brand-cyan/80">{t('assistant.card.suggestionsLabel')}</p>
                <ul className="flex flex-wrap gap-1.5">
                    {SUGGESTIONS.map((suggestion) => (
                        <li key={suggestion.key}>
                            <ScoutLink
                                chat={suggestion.chat}
                                className="group/suggestion flex h-8 items-center gap-1.5 rounded-full bg-blue-50 px-3 text-[0.8125rem] font-semibold text-brand-royal ring-1 ring-brand-blue/15 transition-colors outline-none hover:bg-brand-royal hover:text-white hover:ring-brand-royal focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-brand-cyan/10 dark:text-brand-cyan dark:ring-brand-cyan/20 dark:hover:bg-brand-cyan/20 dark:hover:text-white"
                            >
                                {t(`assistant.card.suggestions.${suggestion.key}`)}
                                <ArrowUpRightIcon className="size-3.5 opacity-70 group-hover/suggestion:opacity-100 rtl:-scale-x-100" />
                            </ScoutLink>
                        </li>
                    ))}
                </ul>
            </div>

            <p className="flex items-center gap-2 border-t pt-3.5 text-xs text-muted-foreground">
                <PlugZapIcon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                {t('assistant.card.connected')}
            </p>
        </section>
    );
}
