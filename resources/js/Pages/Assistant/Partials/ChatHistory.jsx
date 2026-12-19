import ScoutMark from '@/Components/ScoutMark';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useTranslation } from '@/hooks/use-translation';
import { getInitials } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Link, usePage } from '@inertiajs/react';
import { ArrowLeftIcon, EllipsisIcon, PanelLeftCloseIcon, PinIcon, PinOffIcon, PlugZapIcon, SearchIcon, SquarePenIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

const GROUPS = ['pinned', 'today', 'yesterday', 'week', 'earlier'];

const DAY = 24 * 60 * 60 * 1000;

/** The group a chat is listed under, by when it was last used. */
function groupOf(chat, today) {
    if (chat.isPinned) {
        return 'pinned';
    }

    const usedAt = new Date(chat.usedAt).getTime();

    if (usedAt >= today) {
        return 'today';
    }

    return usedAt >= today - DAY ? 'yesterday' : usedAt >= today - 7 * DAY ? 'week' : 'earlier';
}

/**
 * Scout's side panel, on the navy of the app's sidebar: a new chat, search,
 * past chats by when they were last used (pinned ones on top), what the MCP
 * server offers and the way back to the app.
 */
export default function ChatHistory({ chats, toolCount, activeId, onSelect, onNew, onTogglePin, onDelete, onCollapse, onOpenServer }) {
    const { t } = useTranslation();
    const { company } = usePage().props.auth;
    const [query, setQuery] = useState('');
    const needle = query.trim().toLocaleLowerCase();
    const shown = chats.filter((chat) => needle === '' || chat.title.toLocaleLowerCase().includes(needle));

    const today = new Date().setHours(0, 0, 0, 0);

    const groups = GROUPS.map((key) => ({
        key,
        chats: shown.filter((chat) => groupOf(chat, today) === key),
    })).filter((group) => group.chats.length > 0);

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-center gap-3 px-4 pt-5 pb-4">
                <ScoutMark className="size-10 rounded-xl" />
                <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 font-heading text-base font-bold text-white">
                        {t('assistant.name')}
                        <span className="rounded-md bg-gold/20 px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-brand-sun uppercase">{t('assistant.ai')}</span>
                    </p>
                    <p dir="auto" className="truncate text-xs text-sidebar-foreground">
                        {company?.name}
                    </p>
                </div>
                {onCollapse && (
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={onCollapse}
                        aria-label={t('assistant.history.hide')}
                        className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-white"
                    >
                        <PanelLeftCloseIcon className="rtl:-scale-x-100" />
                    </Button>
                )}
            </div>

            <div className="flex flex-col gap-2.5 px-3">
                <Button variant="inverse" className="h-10 w-full justify-start gap-2.5 rounded-xl px-3 font-semibold" onClick={onNew}>
                    <SquarePenIcon data-icon="inline-start" />
                    {t('assistant.newChat')}
                </Button>
                <label className="flex h-9 items-center gap-2 rounded-lg bg-white/[0.06] px-3 inset-ring inset-ring-white/10 transition-shadow focus-within:inset-ring-brand-cyan/60">
                    <SearchIcon aria-hidden="true" className="size-4 shrink-0 text-sidebar-foreground/70" />
                    <span className="sr-only">{t('assistant.history.search')}</span>
                    <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={t('assistant.history.search')}
                        className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-white placeholder:text-sidebar-foreground/60 focus:ring-0 focus:outline-none"
                    />
                </label>
            </div>

            <nav aria-label={t('assistant.history.label')} className="mt-3 flex-1 overflow-y-auto px-3 pb-3">
                {groups.length === 0 && <p className="px-2.5 py-6 text-center text-sm text-sidebar-foreground/70">{t(needle === '' ? 'assistant.history.empty' : 'assistant.history.none')}</p>}

                {groups.map((group) => (
                    <section key={group.key} className="mt-4 first:mt-1">
                        <h2 className="flex items-center gap-1.5 px-2.5 pb-1.5 text-[0.6875rem] font-semibold tracking-wider text-sidebar-foreground/55 uppercase">
                            {group.key === 'pinned' && <PinIcon className="size-3 text-brand-sun" />}
                            {t(`assistant.history.groups.${group.key}`)}
                        </h2>
                        <ul className="flex flex-col gap-0.5">
                            {group.chats.map((chat) => {
                                const isActive = chat.id === activeId;

                                return (
                                    <li key={chat.id} className="group/chat relative">
                                        <button
                                            type="button"
                                            onClick={() => onSelect(chat.id)}
                                            aria-current={isActive ? 'page' : undefined}
                                            className={cn(
                                                'flex h-9 w-full items-center rounded-lg ps-2.5 pe-9 text-start text-sm transition-colors outline-none hover:bg-sidebar-accent hover:text-white focus-visible:ring-2 focus-visible:ring-sidebar-ring',
                                                isActive && 'bg-(--sidebar-sub-active) font-medium text-white',
                                            )}
                                        >
                                            <span dir="auto" className="truncate">
                                                {chat.title}
                                            </span>
                                        </button>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger
                                                render={
                                                    <Button
                                                        variant="ghost"
                                                        size="icon-xs"
                                                        aria-label={t('assistant.history.options', { title: chat.title })}
                                                        className="absolute end-1 top-1/2 -translate-y-1/2 text-sidebar-foreground opacity-0 group-hover/chat:opacity-100 hover:bg-white/10 hover:text-white focus-visible:opacity-100 aria-expanded:opacity-100 max-md:opacity-100"
                                                    />
                                                }
                                            >
                                                <EllipsisIcon />
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="start" className="w-44">
                                                <DropdownMenuGroup>
                                                    <DropdownMenuItem onClick={() => onTogglePin(chat)}>
                                                        {chat.isPinned ? <PinOffIcon /> : <PinIcon />}
                                                        {chat.isPinned ? t('assistant.history.unpin') : t('assistant.history.pin')}
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem variant="destructive" onClick={() => onDelete(chat)}>
                                                        <Trash2Icon />
                                                        {t('assistant.history.delete')}
                                                    </DropdownMenuItem>
                                                </DropdownMenuGroup>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ))}
            </nav>

            <div className="flex flex-col gap-1 border-t border-sidebar-border p-3">
                <button
                    type="button"
                    onClick={onOpenServer}
                    className="flex w-full items-center gap-3 rounded-xl bg-white/[0.06] p-2.5 text-start inset-ring inset-ring-white/10 transition-colors outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                >
                    <span className="relative flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300">
                        <PlugZapIcon className="size-[1.125rem]" />
                        <span aria-hidden="true" className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-brand-navy" />
                    </span>
                    <span className="flex min-w-0 flex-col">
                        <span className="truncate text-[0.8125rem] font-semibold text-white">{t('assistant.mcp.button')}</span>
                        <span className="truncate text-xs text-sidebar-foreground">{t('assistant.mcp.toolCount', { count: toolCount })}</span>
                    </span>
                </button>
                {/* The way back to the app stands out: Scout opens in a tab of its own, and this is how people leave it. */}
                <Link
                    href={route('dashboard')}
                    className="group/back mt-1 flex w-full items-center gap-3 rounded-xl bg-white p-2.5 text-brand-navy shadow-md shadow-black/20 transition-colors outline-none hover:bg-white/90 focus-visible:ring-3 focus-visible:ring-brand-cyan/60"
                >
                    <Avatar className="size-9 rounded-lg after:rounded-lg">
                        <AvatarImage src={company?.logo_url ?? undefined} alt="" className="rounded-lg" />
                        <AvatarFallback className="rounded-lg bg-brand-navy text-xs font-semibold text-white">{getInitials(company?.short_name ?? company?.name ?? 'EC')}</AvatarFallback>
                    </Avatar>
                    <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-heading text-[0.9375rem] font-bold">{t('assistant.backToApp')}</span>
                        <span dir="auto" className="truncate text-xs text-brand-navy/60">
                            {company?.name}
                        </span>
                    </span>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-navy text-white transition-transform group-hover/back:-translate-x-0.5 rtl:group-hover/back:translate-x-0.5">
                        <ArrowLeftIcon className="size-4 rtl:rotate-180" />
                    </span>
                </Link>
            </div>
        </div>
    );
}
