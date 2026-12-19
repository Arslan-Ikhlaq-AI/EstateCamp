import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupTextarea } from '@/components/ui/input-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useStoredState } from '@/hooks/use-stored-state';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { ROOM, loadEarlier, loadMessages, markRead, refresh, resendMessage, sendMessage, startChat, stopChat, tellTyping, threadOf, useChat } from '@/lib/chat';
import { getInitials } from '@/lib/format';
import { cn } from '@/lib/utils';
import { usePage } from '@inertiajs/react';
import {
    Building2Icon,
    CheckCheckIcon,
    CheckIcon,
    ChevronLeftIcon,
    CircleAlertIcon,
    ClockIcon,
    InboxIcon,
    MessagesSquareIcon,
    MinusIcon,
    RefreshCwIcon,
    SearchIcon,
    SendHorizontalIcon,
    SmileIcon,
    XIcon,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

// Each person in one of the theme's solid colours.
const AVATAR_TONES = ['bg-brand-royal', 'bg-violet-600', 'bg-amber-600', 'bg-emerald-600', 'bg-slate-600', 'bg-sky-600'];

const NAME_TONES = [
    'text-brand-royal dark:text-brand-cyan',
    'text-violet-700 dark:text-violet-300',
    'text-amber-700 dark:text-amber-300',
    'text-emerald-700 dark:text-emerald-300',
    'text-slate-700 dark:text-slate-300',
    'text-sky-700 dark:text-sky-300',
];

const EMOJIS = ['👍', '🙏', '👏', '👌', '💪', '✅', '❌', '❤️', '😊', '😂', '😍', '🤔', '😮', '😢', '😡', '🎉', '🔥', '⚠️', '🏠', '🔑', '🔧', '🚰', '⚡', '💰'];

// Longest message the server takes (ChatMessage::MAX_LENGTH).
const MAX_LENGTH = 4000;

const firstName = (name) => name.split(' ')[0];

const watchVisibility = (listener) => {
    document.addEventListener('visibilitychange', listener);

    return () => document.removeEventListener('visibilitychange', listener);
};

/** Whether this browser tab is the one on screen. */
const usePageVisible = () => useSyncExternalStore(watchVisibility, () => document.visibilityState === 'visible');

const dayKey = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/** Words when a message was sent, in the user's own time zone. */
function useWhen() {
    const { t, locale } = useTranslation();
    const { intl } = LOCALES[locale];
    const word = (date, options) => new Intl.DateTimeFormat(intl, { ...options, numberingSystem: 'latn' }).format(date);

    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const time = (moment) => word(new Date(moment), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

    return {
        time,
        // In the list: the time today, else the day.
        short: (moment) => {
            const date = new Date(moment);

            if (dayKey(date) === dayKey(today)) {
                return time(moment);
            }

            if (dayKey(date) === dayKey(yesterday)) {
                return t('teamChat.yesterday');
            }

            return today - date < 6 * 86_400_000 ? word(date, { weekday: 'short' }) : word(date, { day: 'numeric', month: 'short' });
        },
        // Above each day's messages.
        day: (moment) => {
            const date = new Date(moment);

            if (dayKey(date) === dayKey(today)) {
                return t('teamChat.today');
            }

            if (dayKey(date) === dayKey(yesterday)) {
                return t('teamChat.yesterday');
            }

            return word(date, { weekday: 'long', day: 'numeric', month: 'long', ...(date.getFullYear() !== today.getFullYear() && { year: 'numeric' }) });
        },
    };
}

function PersonAvatar({ person, isOnline = false, ringClassName = 'ring-card', className }) {
    return (
        <span className={cn('relative inline-flex size-10 shrink-0', className)}>
            <Avatar className="size-full after:hidden">
                <AvatarFallback className={cn('text-xs font-bold text-white', person ? AVATAR_TONES[person.id % AVATAR_TONES.length] : 'bg-slate-400')}>
                    {person ? getInitials(person.name) : '–'}
                </AvatarFallback>
            </Avatar>
            {isOnline && <span aria-hidden="true" className={cn('absolute -end-0.5 -bottom-0.5 size-3 rounded-full bg-emerald-500 ring-2', ringClassName)} />}
        </span>
    );
}

/** The company room's face: the company's logo, or a building on the brand's royal blue. */
function RoomAvatar({ className }) {
    const { company } = usePage().props.auth;

    return (
        <Avatar className={cn('size-10 rounded-xl after:rounded-xl', className)}>
            {company?.logo_url && <AvatarImage src={company.logo_url} alt="" className="rounded-[inherit] bg-white" />}
            <AvatarFallback className="rounded-[inherit] bg-brand-royal text-white">
                <Building2Icon className="size-5" />
            </AvatarFallback>
        </Avatar>
    );
}

/**
 * The team chat: a round button at the bottom corner of every app page that
 * opens a small chat window with the company's room and everyone who works
 * there. It stays open, on the same conversation, as you move between pages.
 */
export default function TeamChat() {
    const { t } = useTranslation();
    const { chat: config } = usePage().props;
    const chat = useChat();
    const isPageVisible = usePageVisible();
    const panelRef = useRef(null);
    const [isOpen, setOpen] = useStoredState('estatecamp.team-chat.open', false, (value) => typeof value === 'boolean');
    const [openId, setOpenId] = useStoredState('estatecamp.team-chat.conversation', null, (value) => value === null || ['string', 'number'].includes(typeof value));
    const [isAboveFormBar, setAboveFormBar] = useState(false);

    // The conversation may be one left open here by someone of another company, who is not known to this user.
    const activeId = openId === ROOM || chat.people[openId] ? openId : null;
    const activeUnread = activeId === null ? 0 : threadOf(chat, activeId).unread;
    const unread = Object.values(chat.threads).reduce((total, thread) => total + thread.unread, 0);

    useEffect(() => {
        if (config) {
            startChat(config);
        } else {
            stopChat();
        }
    }, [config]);

    // A form's Save bar is pinned to the bottom of the screen; the button and window sit above it.
    useEffect(() => {
        setAboveFormBar(document.querySelector('[data-slot="form-actions"]') !== null);
    }, []);

    // A conversation on screen has been read.
    useEffect(() => {
        if (isOpen && isPageVisible && activeUnread > 0) {
            markRead(activeId);
        }
    }, [isOpen, isPageVisible, activeId, activeUnread]);

    if (!config) {
        return null;
    }

    // Moves focus into the window after the user opens something in it (not when a page restores it).
    const focusSoon = () => requestAnimationFrame(() => panelRef.current?.querySelector('[data-autofocus]')?.focus());

    const toggle = () => {
        setOpen(!isOpen);

        if (!isOpen) {
            focusSoon();
        }
    };

    const show = (id) => {
        setOpenId(id);
        focusSoon();
    };

    const close = () => setOpen(false);

    return (
        <div className="print:hidden">
            {isOpen && (
                <section
                    ref={panelRef}
                    id="team-chat"
                    aria-label={t('teamChat.title')}
                    onKeyDown={(event) => event.key === 'Escape' && close()}
                    className={cn(
                        'fixed inset-x-3 z-40 flex origin-bottom-right flex-col overflow-hidden rounded-2xl bg-card text-card-foreground shadow-(--overlay-shadow) ring-1 ring-slate-200/90 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:slide-in-from-bottom-3 sm:inset-x-auto sm:end-6 sm:w-[26.5rem] rtl:origin-bottom-left dark:ring-white/10',
                        isAboveFormBar
                            ? 'bottom-[9.75rem] h-[min(42rem,calc(100svh-11rem))]'
                            : 'bottom-[5.5rem] h-[min(42rem,calc(100svh-7rem))] sm:bottom-[6.25rem] sm:h-[min(42rem,calc(100svh-7.75rem))]',
                    )}
                >
                    {activeId !== null ? (
                        <Conversation key={activeId} chat={chat} id={activeId} onBack={() => show(null)} onClose={close} />
                    ) : (
                        <Inbox chat={chat} onOpen={show} onClose={close} />
                    )}
                </section>
            )}

            <Button
                size="icon"
                onClick={toggle}
                aria-expanded={isOpen}
                aria-controls="team-chat"
                aria-label={isOpen ? t('teamChat.close') : `${t('teamChat.open')}${unread > 0 ? `, ${t('teamChat.unread', { count: unread })}` : ''}`}
                className={cn(
                    'fixed end-4 z-40 size-14 shadow-lg shadow-brand-royal/35 sm:end-6 hover:shadow-xl hover:shadow-brand-royal/40',
                    isAboveFormBar ? 'bottom-[5.25rem]' : 'bottom-4 sm:bottom-6',
                )}
            >
                <MessagesSquareIcon className={cn('size-6 transition-[scale,rotate,opacity] duration-200', isOpen && 'scale-50 rotate-90 opacity-0')} />
                <XIcon className={cn('absolute size-6 transition-[scale,rotate,opacity] duration-200', !isOpen && 'scale-50 -rotate-90 opacity-0')} />
                {unread > 0 && !isOpen && (
                    <span
                        aria-hidden="true"
                        className="absolute -end-0.5 -top-0.5 flex h-5.5 min-w-5.5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-bold text-white tabular-nums ring-2 ring-background"
                    >
                        {unread > 99 ? '99+' : unread}
                    </span>
                )}
            </Button>
        </div>
    );
}

/**
 * The bar at the top of the window, on the brand's royal blue: a way back,
 * the face and name of what is open, a line about it, and a button to put
 * the window away. `children` go underneath.
 */
function WindowHeader({ title, detail, avatar, onBack, onClose, children }) {
    const { t } = useTranslation();

    return (
        <header className="shrink-0 bg-brand-band px-4 py-3.5 text-white">
            <div className="flex items-center gap-3">
                {onBack && (
                    <Button variant="glass" size="icon-sm" onClick={onBack} aria-label={t('teamChat.back')}>
                        <ChevronLeftIcon className="rtl:rotate-180" />
                    </Button>
                )}
                {avatar}
                <div className="min-w-0 flex-1">
                    <h2 dir="auto" className="truncate font-display text-[1.0625rem] leading-snug font-extrabold tracking-[-0.02em]">
                        {title}
                    </h2>
                    {detail && <p className="truncate text-xs font-medium text-white/75">{detail}</p>}
                </div>
                <Button variant="glass" size="icon-sm" onClick={onClose} aria-label={t('teamChat.minimise')}>
                    <MinusIcon />
                </Button>
            </div>
            {children}
        </header>
    );
}

/**
 * The window's first view: the company room, then the people the user has
 * written with, latest first, then everyone else at the company. Tapping
 * someone is all it takes to write to them.
 */
function Inbox({ chat, onOpen, onClose }) {
    const { t } = useTranslation();
    const { company } = usePage().props.auth;
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const needle = query.trim().toLocaleLowerCase();
    const roomName = company?.name ?? t('teamChat.room');

    const others = Object.values(chat.people).filter((person) => person.id !== chat.me);
    const online = others.filter((person) => chat.online.includes(person.id));
    const unreadCount = Object.values(chat.threads).filter((thread) => thread.unread > 0).length;

    const shows = (id, words) => {
        const thread = threadOf(chat, id);

        return (filter === 'all' || thread.unread > 0) && (needle === '' || [...words, thread.last?.body].some((word) => word?.toLocaleLowerCase().includes(needle)));
    };

    const found = others.filter((person) => shows(person.id, [person.name, person.role]));
    const direct = found.filter((person) => threadOf(chat, person.id).last).sort((a, b) => threadOf(chat, b.id).last.id - threadOf(chat, a.id).last.id);
    const rest = found.filter((person) => !threadOf(chat, person.id).last && person.isActive).sort((a, b) => a.name.localeCompare(b.name));
    const showsRoom = shows(ROOM, [roomName]);

    return (
        <>
            <WindowHeader title={t('teamChat.title')} detail={company?.name} onClose={onClose}>
                {online.length > 0 && (
                    <div className="mt-3 flex items-center gap-3">
                        <div className="flex -space-x-1 rtl:space-x-reverse">
                            {online.slice(0, 5).map((person) => (
                                <PersonAvatar key={person.id} person={person} className="size-8 rounded-full ring-2 ring-white" />
                            ))}
                        </div>
                        <span className="flex items-center gap-2 text-xs font-semibold text-white/90">
                            <span aria-hidden="true" className="size-2 rounded-full bg-emerald-400" />
                            {t('teamChat.onlineNow', { count: online.length })}
                        </span>
                    </div>
                )}
            </WindowHeader>

            <div className="flex shrink-0 flex-col gap-3 border-b border-slate-100 px-4 py-3.5 dark:border-border">
                <InputGroup>
                    <InputGroupAddon>
                        <SearchIcon />
                    </InputGroupAddon>
                    <InputGroupInput
                        data-autofocus
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        aria-label={t('teamChat.search')}
                        placeholder={t('teamChat.search')}
                    />
                </InputGroup>
                <Tabs value={filter} onValueChange={setFilter}>
                    <TabsList aria-label={t('teamChat.filterLabel')} className="w-full">
                        {['all', 'unread'].map((option) => (
                            <TabsTrigger key={option} value={option} className="group/filter">
                                {t(`teamChat.filters.${option}`)}
                                {option === 'unread' && unreadCount > 0 && (
                                    <span className="rounded-full bg-brand-royal/10 px-1.5 text-xs leading-5 font-bold text-brand-royal tabular-nums group-data-active/filter:bg-white/20 group-data-active/filter:text-white dark:bg-white/10 dark:text-foreground">
                                        {unreadCount}
                                    </span>
                                )}
                            </TabsTrigger>
                        ))}
                    </TabsList>
                </Tabs>
            </div>

            <div className="flex-1 overflow-y-auto px-2 pt-2 pb-3">
                {chat.status === 'failed' ? (
                    <CouldNotLoad onRetry={refresh} />
                ) : chat.status !== 'ready' ? (
                    <LoadingRows />
                ) : !showsRoom && found.length === 0 ? (
                    <Empty className="h-full">
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <InboxIcon />
                            </EmptyMedia>
                            <EmptyTitle>{needle ? t('teamChat.noMatches', { query: query.trim() }) : t('teamChat.noUnread')}</EmptyTitle>
                            {!needle && <EmptyDescription>{t('teamChat.noUnreadHint')}</EmptyDescription>}
                        </EmptyHeader>
                    </Empty>
                ) : (
                    <>
                        {showsRoom && (
                            <>
                                <ListLabel>{t('teamChat.companyRoom')}</ListLabel>
                                <ThreadRow chat={chat} id={ROOM} name={roomName} hint={t('teamChat.roomHint')} avatar={<RoomAvatar className="size-11" />} onOpen={onOpen} />
                            </>
                        )}
                        {[
                            ['direct', direct],
                            ['people', rest],
                        ].map(
                            ([group, people]) =>
                                people.length > 0 && (
                                    <div key={group}>
                                        <ListLabel>{t(`teamChat.${group}`)}</ListLabel>
                                        {people.map((person) => (
                                            <ThreadRow
                                                key={person.id}
                                                chat={chat}
                                                id={person.id}
                                                name={person.name}
                                                hint={person.role}
                                                avatar={<PersonAvatar person={person} isOnline={chat.online.includes(person.id)} className="size-11" />}
                                                onOpen={onOpen}
                                            />
                                        ))}
                                    </div>
                                ),
                        )}
                    </>
                )}
            </div>
        </>
    );
}

function ListLabel({ children }) {
    return <p className="px-3 pt-4 pb-1.5 text-[0.75rem] font-bold tracking-[0.1em] text-slate-500 uppercase first:pt-1.5 dark:text-muted-foreground">{children}</p>;
}

function LoadingRows() {
    return (
        <div aria-busy="true" className="flex flex-col gap-1 pt-2">
            {[0, 1, 2, 3, 4].map((row) => (
                <div key={row} className="flex items-center gap-3 px-3 py-2.5">
                    <Skeleton className="size-11 rounded-full" />
                    <div className="flex flex-1 flex-col gap-2">
                        <Skeleton className="h-3.5 w-2/5" />
                        <Skeleton className="h-3 w-4/5" />
                    </div>
                </div>
            ))}
        </div>
    );
}

function CouldNotLoad({ onRetry }) {
    const { t } = useTranslation();

    return (
        <Empty className="h-full">
            <EmptyHeader>
                <EmptyMedia variant="icon">
                    <CircleAlertIcon />
                </EmptyMedia>
                <EmptyTitle>{t('teamChat.failed')}</EmptyTitle>
            </EmptyHeader>
            <Button variant="soft" onClick={onRetry}>
                <RefreshCwIcon data-icon="inline-start" />
                {t('teamChat.tryAgain')}
            </Button>
        </Empty>
    );
}

/** One conversation in the list; `hint` shows where nothing was said yet. */
function ThreadRow({ chat, id, name, hint, avatar, onOpen }) {
    const { t } = useTranslation();
    const when = useWhen();
    const { last, unread, typing } = threadOf(chat, id);
    const hasUnread = unread > 0;

    let preview = hint;

    if (typing) {
        preview = <span className="text-brand-royal dark:text-brand-cyan">{t('teamChat.typing', { name: firstName(chat.people[typing]?.name ?? name) })}</span>;
    } else if (last?.userId === chat.me) {
        preview = t('teamChat.youSaid', { text: last.body });
    } else if (last) {
        preview = id === ROOM ? t('teamChat.theySaid', { name: firstName(chat.people[last.userId]?.name ?? t('teamChat.formerMember')), text: last.body }) : last.body;
    }

    return (
        <button
            type="button"
            onClick={() => onOpen(id)}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition-colors outline-none hover:bg-blue-50 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-muted"
        >
            {avatar}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-baseline justify-between gap-2">
                    <span dir="auto" className="truncate font-display text-sm font-bold tracking-[-0.01em] text-heading">
                        {name}
                    </span>
                    {last && (
                        <span className={cn('shrink-0 text-xs tabular-nums', hasUnread ? 'font-bold text-brand-royal dark:text-brand-cyan' : 'text-slate-500 dark:text-muted-foreground')}>
                            {when.short(last.sentAt)}
                        </span>
                    )}
                </span>
                <span className="flex items-center justify-between gap-2">
                    <span dir="auto" className={cn('truncate text-xs', hasUnread ? 'font-semibold text-foreground' : 'text-slate-500 dark:text-muted-foreground')}>
                        {preview}
                    </span>
                    {hasUnread && (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-royal px-1.5 text-xs font-bold text-white tabular-nums dark:bg-brand-cyan dark:text-brand-navy">
                            <span className="sr-only">{t('teamChat.unread', { count: unread })}</span>
                            <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>
                        </span>
                    )}
                </span>
            </span>
        </button>
    );
}

/**
 * One conversation: who it is with, the messages by day, and a box to write in.
 */
function Conversation({ chat, id, onBack, onClose }) {
    const { t } = useTranslation();
    const when = useWhen();
    const { company } = usePage().props.auth;
    const scrollRef = useRef(null);
    const isAtEnd = useRef(true);
    const shown = useRef({ firstId: null, lastId: null, height: 0 });
    const { messages, hasMore, isLoadingMore, hasFailed, typing, readByOther } = threadOf(chat, id);
    const isRoom = id === ROOM;
    const person = isRoom ? null : chat.people[id];
    const typist = typing ? chat.people[typing] : null;
    const name = isRoom ? (company?.name ?? t('teamChat.room')) : person.name;

    useEffect(() => {
        if (chat.status === 'ready' && messages === null && !hasFailed) {
            loadMessages(id);
        }
    }, [chat.status, id, messages, hasFailed]);

    // A new message scrolls into view; earlier ones are added above without moving what is being read.
    useLayoutEffect(() => {
        const box = scrollRef.current;
        const firstId = messages?.[0]?.id ?? null;
        const lastId = messages?.at(-1)?.id ?? null;

        if (lastId !== shown.current.lastId || shown.current.firstId === null) {
            box.scrollTop = box.scrollHeight;
        } else if (firstId !== shown.current.firstId) {
            box.scrollTop += box.scrollHeight - shown.current.height;
        }

        shown.current = { firstId, lastId, height: box.scrollHeight };
    }, [messages]);

    // Reading the latest message stays that way when someone starts typing, or the keyboard or emojis take up room.
    const keepAtEnd = () => {
        if (isAtEnd.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    };

    useLayoutEffect(keepAtEnd, [typist]);

    useEffect(() => {
        const observer = new ResizeObserver(keepAtEnd);
        observer.observe(scrollRef.current);

        return () => observer.disconnect();
    }, []);

    let status;

    if (typist) {
        status = t('teamChat.typing', { name: firstName(typist.name) });
    } else if (isRoom) {
        const members = t('common.members', { count: Object.values(chat.people).filter((member) => member.isActive).length });
        const online = Object.values(chat.people).filter((member) => chat.online.includes(member.id)).length;

        status = online > 0 ? t('teamChat.roomStatus', { members, online }) : members;
    } else {
        status = chat.online.includes(id) ? t('teamChat.online') : person.role;
    }

    // Messages grouped by day; within a day, a run from one sender shows its name and face once.
    const days = [];

    (messages ?? []).forEach((message, index) => {
        const day = dayKey(new Date(message.sentAt));
        const previous = messages[index - 1];
        const next = messages[index + 1];
        const startsDay = !previous || dayKey(new Date(previous.sentAt)) !== day;

        if (startsDay) {
            days.push({ day, sentAt: message.sentAt, messages: [] });
        }

        days.at(-1).messages.push({
            ...message,
            startsRun: startsDay || previous.userId !== message.userId,
            endsRun: !next || next.userId !== message.userId || dayKey(new Date(next.sentAt)) !== day,
        });
    });

    return (
        <>
            <WindowHeader
                title={name}
                detail={status}
                avatar={
                    isRoom ? (
                        <RoomAvatar className="ring-2 ring-white/80" />
                    ) : (
                        <PersonAvatar person={person} isOnline={chat.online.includes(id)} ringClassName="ring-white" className="rounded-full ring-2 ring-white/80" />
                    )
                }
                onBack={onBack}
                onClose={onClose}
            />

            <div
                ref={scrollRef}
                onScroll={({ currentTarget: box }) => {
                    isAtEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
                }}
                className="flex flex-1 flex-col gap-1 overflow-y-auto bg-canvas px-4 py-4"
                aria-live="polite"
            >
                {messages === null ? (
                    hasFailed ? (
                        <CouldNotLoad onRetry={() => loadMessages(id)} />
                    ) : (
                        <div aria-busy="true" className="mt-auto flex flex-col gap-3">
                            <Skeleton className="h-14 w-3/5 rounded-2xl" />
                            <Skeleton className="h-10 w-1/2 self-end rounded-2xl" />
                            <Skeleton className="h-16 w-2/3 rounded-2xl" />
                        </div>
                    )
                ) : (
                    messages.length === 0 && (
                        <Empty>
                            <EmptyHeader>
                                <EmptyMedia>
                                    {isRoom ? <RoomAvatar className="size-16 rounded-2xl" /> : <PersonAvatar person={person} className="size-16 [&_[data-slot=avatar-fallback]]:text-lg" />}
                                </EmptyMedia>
                                <EmptyTitle>{isRoom ? t('teamChat.startRoomTitle') : t('teamChat.startTitle', { name: firstName(person.name) })}</EmptyTitle>
                                <EmptyDescription>{isRoom ? t('teamChat.startRoomHint') : t('teamChat.startHint')}</EmptyDescription>
                            </EmptyHeader>
                        </Empty>
                    )
                )}

                {hasMore && (
                    <Button variant="soft" size="sm" disabled={isLoadingMore} onClick={() => loadEarlier(id)} className="self-center">
                        {t('teamChat.earlier')}
                    </Button>
                )}

                {days.map((group) => (
                    <div key={group.day} className="flex flex-col gap-1">
                        <div className="my-2 flex justify-center">
                            <span className="rounded-full bg-card px-3 py-1 text-xs font-semibold text-slate-500 shadow-xs ring-1 ring-slate-200/90 dark:text-muted-foreground dark:ring-white/10">
                                {when.day(group.sentAt)}
                            </span>
                        </div>
                        {group.messages.map((message) => (
                            <MessageBubble
                                key={message.id}
                                message={message}
                                time={when.time(message.sentAt)}
                                sender={chat.people[message.userId]}
                                isMine={message.userId === chat.me}
                                isRoom={isRoom}
                                isRead={!isRoom && message.id <= readByOther}
                                onResend={() => resendMessage(id, message)}
                            />
                        ))}
                    </div>
                ))}

                {typist && (
                    <div className="mt-2 flex items-end gap-2">
                        <PersonAvatar person={typist} className="size-7" />
                        <div className="flex h-9 items-center gap-1 rounded-2xl rounded-es-md bg-card px-3.5 shadow-xs ring-1 ring-slate-200/90 dark:ring-white/10">
                            {[0, 150, 300].map((delay) => (
                                <span
                                    key={delay}
                                    aria-hidden="true"
                                    style={{ animationDelay: `${delay}ms` }}
                                    className="size-1.5 rounded-full bg-brand-blue/60 motion-safe:animate-bounce dark:bg-brand-cyan/70"
                                />
                            ))}
                            <span className="sr-only">{t('teamChat.typing', { name: typist.name })}</span>
                        </div>
                    </div>
                )}
            </div>

            {isRoom || person.isActive ? (
                <Composer
                    placeholder={isRoom ? t('teamChat.placeholderRoom') : t('teamChat.placeholder', { name: firstName(person.name) })}
                    onType={() => tellTyping(id)}
                    onSend={(text) => sendMessage(id, text)}
                />
            ) : (
                <p className="shrink-0 border-t border-slate-200/80 bg-card px-4 py-4 text-center text-xs font-medium text-slate-500 dark:border-border dark:text-muted-foreground">
                    {t('teamChat.cannotWrite', { name: firstName(person.name) })}
                </p>
            )}
        </>
    );
}

function MessageBubble({ message, time, sender, isMine, isRoom, isRead, onResend }) {
    const { t } = useTranslation();
    const status = message.status ?? (isRead ? 'read' : 'sent');
    const StatusIcon = { sending: ClockIcon, failed: CircleAlertIcon, sent: CheckIcon, read: CheckCheckIcon }[status];

    return (
        <div className={cn('flex items-end gap-2', message.startsRun && 'mt-2', isMine && 'flex-row-reverse')}>
            {isRoom && !isMine && (message.endsRun ? <PersonAvatar person={sender} className="size-7" /> : <span aria-hidden="true" className="w-7 shrink-0" />)}

            <div className={cn('flex max-w-[80%] min-w-0 flex-col gap-1', isMine ? 'items-end' : 'items-start')}>
                {isRoom && !isMine && message.startsRun && (
                    <span className={cn('px-1 text-xs font-bold', sender ? NAME_TONES[sender.id % NAME_TONES.length] : 'text-slate-500')}>{sender?.name ?? t('teamChat.formerMember')}</span>
                )}

                <div
                    className={cn(
                        'max-w-full min-w-0 rounded-2xl px-3.5 py-2.5 text-sm',
                        isMine ? 'bg-brand-royal text-white shadow-md shadow-brand-royal/20 dark:shadow-none' : 'bg-card shadow-xs ring-1 ring-slate-200/90 dark:ring-white/10',
                        isMine && message.endsRun && 'rounded-ee-md',
                        !isMine && message.endsRun && 'rounded-es-md',
                    )}
                >
                    <p dir="auto" className="break-words whitespace-pre-wrap">
                        {message.body}
                        <span className={cn('float-end ms-3 mt-1.5 inline-flex items-center gap-1 text-[0.75rem] leading-none tabular-nums', isMine ? 'text-white/75' : 'text-slate-500 dark:text-muted-foreground')}>
                            {time}
                            {isMine && (
                                <>
                                    <StatusIcon aria-hidden="true" className={cn('size-3.5', status === 'read' && 'text-sidebar-primary')} />
                                    <span className="sr-only">{t(`teamChat.status.${status}`)}</span>
                                </>
                            )}
                        </span>
                    </p>
                </div>

                {status === 'failed' && (
                    <button
                        type="button"
                        onClick={onResend}
                        className="rounded-full px-1 text-xs font-semibold text-destructive underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                        {t('teamChat.sendAgain')}
                    </button>
                )}
            </div>
        </div>
    );
}

/**
 * The box to write a message in: Enter sends, Shift+Enter starts a new line.
 */
function Composer({ placeholder, onType, onSend }) {
    const { t } = useTranslation();
    const formRef = useRef(null);
    const [text, setText] = useState('');
    const [isPickingEmoji, setPickingEmoji] = useState(false);

    const submit = (event) => {
        event.preventDefault();

        if (text.trim() === '') {
            return;
        }

        onSend(text.trim());
        setText('');
        setPickingEmoji(false);
    };

    return (
        <form ref={formRef} onSubmit={submit} className="flex shrink-0 flex-col gap-2 border-t border-slate-200/80 bg-card p-3 dark:border-border">
            {isPickingEmoji && (
                <div role="group" aria-label={t('teamChat.emoji')} className="grid grid-cols-8 gap-1">
                    {EMOJIS.map((emoji) => (
                        <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                                setText((current) => current + emoji);
                                formRef.current.querySelector('textarea').focus();
                            }}
                            className="flex h-10 items-center justify-center rounded-xl text-xl outline-none hover:bg-blue-50 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-muted"
                        >
                            {emoji}
                        </button>
                    ))}
                </div>
            )}
            <div className="flex items-end gap-2">
                <InputGroup className="min-h-11 flex-1 items-end rounded-[1.375rem] ps-2.5 pe-1.5">
                    <InputGroupTextarea
                        data-autofocus
                        rows={1}
                        dir="auto"
                        value={text}
                        maxLength={MAX_LENGTH}
                        aria-label={placeholder}
                        placeholder={placeholder}
                        onChange={(event) => {
                            setText(event.target.value);
                            onType();
                        }}
                        onKeyDown={(event) => event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && submit(event)}
                        className="max-h-32 min-h-10.5 min-w-0 px-1.5 py-2.5"
                    />
                    <InputGroupButton
                        size="icon-sm"
                        aria-expanded={isPickingEmoji}
                        aria-label={t('teamChat.emoji')}
                        onClick={() => setPickingEmoji(!isPickingEmoji)}
                        className="mb-1.5 rounded-full text-slate-500 dark:text-muted-foreground"
                    >
                        <SmileIcon />
                    </InputGroupButton>
                </InputGroup>
                <Button type="submit" size="icon" disabled={text.trim() === ''} aria-label={t('teamChat.send')} className="size-11">
                    <SendHorizontalIcon className="size-4.5 rtl:-scale-x-100" />
                </Button>
            </div>
        </form>
    );
}
