import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useStoredState } from '@/hooks/use-stored-state';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { getInitials } from '@/lib/format';
import { COMPANY_SIZE, CONVERSATIONS, TEAM } from '@/lib/team-chat-sample';
import { cn } from '@/lib/utils';
import { usePage } from '@inertiajs/react';
import {
    Building2Icon,
    CheckCheckIcon,
    CheckIcon,
    ChevronLeftIcon,
    DownloadIcon,
    FileSpreadsheetIcon,
    FileTextIcon,
    ImageIcon,
    InboxIcon,
    MessagesSquareIcon,
    MinusIcon,
    PaperclipIcon,
    SearchIcon,
    SendHorizontalIcon,
    SmileIcon,
    SquarePenIcon,
    XIcon,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const AVATAR_TONES = [
    'from-brand-cyan to-[#0b4f8a]',
    'from-violet-400 to-violet-600',
    'from-amber-300 to-amber-500',
    'from-emerald-400 to-emerald-600',
    'from-rose-400 to-rose-600',
    'from-sky-400 to-indigo-600',
];

const NAME_TONES = [
    'text-brand-ink',
    'text-violet-600 dark:text-violet-400',
    'text-amber-700 dark:text-amber-400',
    'text-emerald-700 dark:text-emerald-400',
    'text-rose-600 dark:text-rose-400',
    'text-indigo-600 dark:text-indigo-400',
];

const PRESENCE_DOTS = { online: 'bg-success', away: 'bg-gold', offline: 'bg-muted-foreground/50' };

const ATTACHMENTS = {
    pdf: { icon: FileTextIcon, tone: 'bg-destructive/12 text-destructive' },
    sheet: { icon: FileSpreadsheetIcon, tone: 'bg-success/12 text-success' },
    image: { icon: ImageIcon, tone: 'bg-brand-cyan/12 text-brand-ink' },
};

const people = Object.fromEntries(TEAM.map((person) => [person.id, person]));

// Messages sent during the visit are kept here, so they survive moving between pages.
let keptConversations = null;

/** Sorts by the latest message: a new, empty conversation first. */
const latestFirst = (a, b) => latestKey(b) - latestKey(a);

function latestKey(conversation) {
    const last = conversation.messages.at(-1);

    if (!last) {
        return Number.POSITIVE_INFINITY;
    }

    const [hours, minutes] = last.time.split(':').map(Number);

    return last.day * 10_000 + hours * 60 + minutes;
}

/** When to put a conversation's latest message in the list: the time today, else the day. */
function useWhen() {
    const { t, locale } = useTranslation();
    const intl = LOCALES[locale].intl;

    return {
        short: (message) => {
            if (message.day === 0) {
                return message.time;
            }

            if (message.day === -1) {
                return t('teamChat.yesterday');
            }

            return new Intl.DateTimeFormat(intl, { weekday: 'short' }).format(dayFromToday(message.day));
        },
        long: (day) => {
            if (day === 0) {
                return t('teamChat.today');
            }

            if (day === -1) {
                return t('teamChat.yesterday');
            }

            return new Intl.DateTimeFormat(intl, { weekday: 'long', day: 'numeric', month: 'long', numberingSystem: 'latn' }).format(dayFromToday(day));
        },
        lastSeen: (minutes) => {
            const relative = new Intl.RelativeTimeFormat(intl, { numeric: 'auto', numberingSystem: 'latn' });

            if (minutes < 60) {
                return relative.format(-minutes, 'minute');
            }

            return minutes < 1440 ? relative.format(-Math.round(minutes / 60), 'hour') : relative.format(-Math.round(minutes / 1440), 'day');
        },
    };
}

function dayFromToday(offset) {
    const day = new Date();
    day.setDate(day.getDate() + offset);

    return day;
}

function PersonAvatar({ person, showPresence = false, ringClassName = 'ring-popover', className }) {
    return (
        <span className={cn('relative inline-flex size-10 shrink-0', className)}>
            <Avatar className="size-full after:hidden">
                <AvatarFallback className={cn('bg-linear-to-br text-[0.75rem] font-bold text-white', AVATAR_TONES[person.tone % AVATAR_TONES.length])}>
                    {getInitials(person.name)}
                </AvatarFallback>
            </Avatar>
            {showPresence && (
                <span
                    aria-hidden="true"
                    className={cn('absolute -end-0.5 -bottom-0.5 size-3 rounded-full ring-2', ringClassName, PRESENCE_DOTS[person.presence])}
                />
            )}
        </span>
    );
}

/** The company room's face: the company's logo, or a building on the brand gradient. */
function RoomAvatar({ className }) {
    const { company } = usePage().props.auth;

    return (
        <Avatar className={cn('size-10 rounded-xl after:rounded-xl', className)}>
            {company?.logo_url && <AvatarImage src={company.logo_url} alt="" className="rounded-[inherit] bg-white" />}
            <AvatarFallback className="rounded-[inherit] bg-linear-to-br from-brand-cyan to-brand-navy text-white rtl:bg-linear-to-bl">
                <Building2Icon className="size-5" />
            </AvatarFallback>
        </Avatar>
    );
}

/** What a conversation is called: the company's name for the room, the person's otherwise. */
function useConversationName() {
    const { t } = useTranslation();
    const { company } = usePage().props.auth;

    return (conversation) => (conversation.kind === 'room' ? (company?.name ?? t('teamChat.room')) : people[conversation.memberId].name);
}

/**
 * The team chat: a round button at the bottom corner of every app page that
 * opens a small chat window with the whole company's room and one-to-one
 * messages. It stays open, on the same conversation, as you move between
 * pages. A preview on sample people and messages: what you send stays on
 * this screen until chat has a backend.
 */
export default function TeamChat() {
    const { t } = useTranslation();
    const panelRef = useRef(null);
    const [isOpen, setOpen] = useStoredState('estatecamp.team-chat.open', false, (value) => typeof value === 'boolean');
    const [openId, setOpenId] = useStoredState('estatecamp.team-chat.conversation', null, (value) => value === null || typeof value === 'string');
    const [isPicking, setPicking] = useState(false);
    const [conversations, setConversations] = useState(() => keptConversations ?? CONVERSATIONS);
    const [isAboveFormBar, setAboveFormBar] = useState(false);

    const active = conversations.find((conversation) => conversation.id === openId) ?? null;
    const unread = conversations.reduce((total, conversation) => total + (conversation.unread ?? 0), 0);

    useEffect(() => {
        keptConversations = conversations;
    }, [conversations]);

    // A form's Save bar is pinned to the bottom of the screen; the button and window sit above it.
    useEffect(() => {
        setAboveFormBar(document.querySelector('[data-slot="form-actions"]') !== null);
    }, []);

    // A conversation on screen has been read, including one restored when a page opens.
    useEffect(() => {
        if (isOpen && active?.unread) {
            setConversations((list) => list.map((conversation) => (conversation.id === active.id ? { ...conversation, unread: 0 } : conversation)));
        }
    }, [isOpen, active]);

    // Moves focus into the window after the user opens something in it (not when a page restores it).
    const focusSoon = () => requestAnimationFrame(() => panelRef.current?.querySelector('[data-autofocus]')?.focus());

    const toggle = () => {
        setOpen(!isOpen);

        if (!isOpen) {
            focusSoon();
        }
    };

    const close = () => setOpen(false);

    const show = (id) => {
        setPicking(false);
        setOpenId(id);
        focusSoon();
    };

    const startWith = (personId) => {
        const existing = conversations.find((conversation) => conversation.memberId === personId);

        if (!existing) {
            setConversations((list) => [...list, { id: personId, kind: 'direct', memberId: personId, messages: [] }]);
        }

        show(existing?.id ?? personId);
    };

    const send = (text) => {
        const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
        const message = { id: `sent-${Date.now()}`, from: 'me', day: 0, time, text, status: 'sent' };

        setConversations((list) =>
            list.map((conversation) => (conversation.id === active.id ? { ...conversation, typing: null, messages: [...conversation.messages, message] } : conversation)),
        );
    };

    const pickSomeone = () => {
        setPicking(true);
        focusSoon();
    };

    const back = () => {
        setPicking(false);
        setOpenId(null);
        focusSoon();
    };

    return (
        <div className="print:hidden">
            {isOpen && (
                <section
                    ref={panelRef}
                    id="team-chat"
                    aria-label={t('teamChat.title')}
                    onKeyDown={(event) => event.key === 'Escape' && close()}
                    className={cn(
                        'fixed inset-x-3 z-40 flex origin-bottom-right flex-col overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-(--overlay-shadow) ring-1 ring-foreground/10 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:slide-in-from-bottom-3 sm:inset-x-auto sm:end-6 sm:w-[25.5rem] rtl:origin-bottom-left',
                        isAboveFormBar
                            ? 'bottom-[9.75rem] h-[min(40rem,calc(100svh-11rem))]'
                            : 'bottom-[5.5rem] h-[min(40rem,calc(100svh-7rem))] sm:bottom-[6.25rem] sm:h-[min(40rem,calc(100svh-7.75rem))]',
                    )}
                >
                    {isPicking ? (
                        <NewMessage onPick={startWith} onBack={back} onClose={close} />
                    ) : active ? (
                        <Conversation conversation={active} onBack={back} onClose={close} onSend={send} />
                    ) : (
                        <Inbox conversations={conversations} onOpen={show} onNew={pickSomeone} onClose={close} />
                    )}
                </section>
            )}

            <button
                type="button"
                onClick={toggle}
                aria-expanded={isOpen}
                aria-controls="team-chat"
                aria-label={isOpen ? t('teamChat.close') : `${t('teamChat.open')}${unread > 0 ? `, ${t('teamChat.unread', { count: unread })}` : ''}`}
                className={cn(
                    'fixed end-4 z-40 flex size-14 items-center justify-center rounded-full bg-linear-to-br from-brand-cyan to-brand-navy text-white shadow-lg shadow-brand-navy/30 inset-ring inset-ring-white/20 transition-[translate,box-shadow] duration-200 outline-none hover:-translate-y-0.5 hover:shadow-xl hover:shadow-brand-cyan/30 focus-visible:ring-4 focus-visible:ring-ring/50 motion-reduce:hover:translate-y-0 sm:end-6 rtl:bg-linear-to-bl',
                    isAboveFormBar ? 'bottom-[5.25rem]' : 'bottom-4 sm:bottom-6',
                )}
            >
                <MessagesSquareIcon className={cn('size-6 transition-[scale,rotate,opacity] duration-200', isOpen && 'scale-50 rotate-90 opacity-0')} />
                <XIcon className={cn('absolute size-6 transition-[scale,rotate,opacity] duration-200', !isOpen && 'scale-50 -rotate-90 opacity-0')} />
                {unread > 0 && !isOpen && (
                    <span
                        aria-hidden="true"
                        className="absolute -end-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[0.6875rem] font-bold text-white ring-2 ring-background"
                    >
                        {unread > 9 ? '9+' : unread}
                    </span>
                )}
            </button>
        </div>
    );
}

/**
 * The window's first view: the company room, then each one-to-one
 * conversation, latest first, with search and an unread filter.
 */
function Inbox({ conversations, onOpen, onNew, onClose }) {
    const { t } = useTranslation();
    const nameOf = useConversationName();
    const { company } = usePage().props.auth;
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const online = TEAM.filter((person) => person.presence === 'online');
    const needle = query.trim().toLocaleLowerCase();
    const unreadCount = conversations.filter((conversation) => conversation.unread > 0).length;

    const shows = (conversation) =>
        (filter === 'all' || conversation.unread > 0) &&
        (needle === '' ||
            nameOf(conversation).toLocaleLowerCase().includes(needle) ||
            conversation.messages.some((message) => message.text?.toLocaleLowerCase().includes(needle)));

    const room = conversations.filter((conversation) => conversation.kind === 'room' && shows(conversation));
    const direct = conversations.filter((conversation) => conversation.kind === 'direct' && shows(conversation)).sort(latestFirst);

    return (
        <>
            <header className="relative isolate shrink-0 overflow-hidden bg-brand-navy px-4 pt-4 pb-4 text-white">
                <div aria-hidden="true" className="pointer-events-none absolute -end-16 -top-24 -z-10 size-56 rounded-full bg-brand-cyan/35 blur-3xl" />
                <div aria-hidden="true" className="pointer-events-none absolute -start-12 -bottom-24 -z-10 size-44 rounded-full bg-gold/15 blur-3xl" />

                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <h2 className="font-heading text-lg font-bold">{t('teamChat.title')}</h2>
                            <Badge className="h-5 bg-white/12 px-2 text-[0.6875rem] text-white inset-ring inset-ring-white/15">{t('teamChat.preview')}</Badge>
                        </div>
                        <p dir="auto" className="truncate text-[0.8125rem] text-white/65">
                            {company?.name}
                        </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                        <Button variant="glass" size="icon-sm" onClick={onNew} aria-label={t('teamChat.newMessage')}>
                            <SquarePenIcon />
                        </Button>
                        <Button variant="glass" size="icon-sm" onClick={onClose} aria-label={t('teamChat.minimise')}>
                            <MinusIcon />
                        </Button>
                    </div>
                </div>

                <div className="mt-4 flex items-center gap-3">
                    <div className="flex -space-x-2 rtl:space-x-reverse">
                        {online.slice(0, 4).map((person) => (
                            <PersonAvatar key={person.id} person={person} className="size-8 rounded-full ring-2 ring-brand-navy" />
                        ))}
                    </div>
                    <span className="flex items-center gap-1.5 text-[0.8125rem] text-white/80">
                        <span aria-hidden="true" className="size-2 rounded-full bg-success ring-2 ring-success/30" />
                        {t('teamChat.onlineNow', { count: online.length })}
                    </span>
                </div>

                <label className="mt-4 flex h-10 items-center gap-2 rounded-xl bg-white/10 px-3 inset-ring inset-ring-white/12 transition-shadow focus-within:inset-ring-brand-cyan/60">
                    <SearchIcon aria-hidden="true" className="size-4 shrink-0 text-white/60" />
                    <span className="sr-only">{t('teamChat.search')}</span>
                    <input
                        data-autofocus
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={t('teamChat.search')}
                        className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-white placeholder:text-white/50 focus:ring-0 focus:outline-none"
                    />
                </label>
            </header>

            <div role="group" aria-label={t('teamChat.filterLabel')} className="flex shrink-0 gap-1.5 px-3 pt-3">
                {['all', 'unread'].map((option) => (
                    <button
                        key={option}
                        type="button"
                        aria-pressed={filter === option}
                        onClick={() => setFilter(option)}
                        className="flex h-7 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    >
                        {t(`teamChat.filters.${option}`)}
                        {option === 'unread' && unreadCount > 0 && <span className="tabular-nums opacity-80">{unreadCount}</span>}
                    </button>
                ))}
            </div>

            <div className="flex-1 overflow-y-auto px-2 pt-2 pb-3">
                {room.length + direct.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                        <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-cyan/10 text-brand-ink">
                            <InboxIcon className="size-5" />
                        </span>
                        <p className="font-medium">{needle ? t('teamChat.noMatches', { query: query.trim() }) : t('teamChat.noUnread')}</p>
                        {!needle && <p className="text-[0.8125rem] text-muted-foreground">{t('teamChat.noUnreadHint')}</p>}
                    </div>
                ) : (
                    <>
                        {room.length > 0 && (
                            <>
                                <ListLabel>{t('teamChat.companyRoom')}</ListLabel>
                                {room.map((conversation) => (
                                    <ConversationRow key={conversation.id} conversation={conversation} onOpen={onOpen} />
                                ))}
                            </>
                        )}
                        {direct.length > 0 && (
                            <>
                                <ListLabel>{t('teamChat.direct')}</ListLabel>
                                {direct.map((conversation) => (
                                    <ConversationRow key={conversation.id} conversation={conversation} onOpen={onOpen} />
                                ))}
                            </>
                        )}
                    </>
                )}
            </div>
        </>
    );
}

function ListLabel({ children }) {
    return <p className="px-2.5 pt-3 pb-1.5 text-[0.6875rem] font-semibold tracking-wider text-muted-foreground uppercase first:pt-1">{children}</p>;
}

function ConversationRow({ conversation, onOpen }) {
    const { t } = useTranslation();
    const when = useWhen();
    const nameOf = useConversationName();
    const isRoom = conversation.kind === 'room';
    const last = conversation.messages.at(-1);
    const hasUnread = conversation.unread > 0;

    let preview = t('teamChat.startTitle', { name: nameOf(conversation).split(' ')[0] });

    if (last) {
        const text = last.text || `📎 ${last.attachment.name}`;

        if (last.from === 'me') {
            preview = t('teamChat.youSaid', { text });
        } else {
            preview = isRoom ? t('teamChat.theySaid', { name: people[last.from].name.split(' ')[0], text }) : text;
        }
    }

    return (
        <button
            type="button"
            onClick={() => onOpen(conversation.id)}
            className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-start transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
            {isRoom ? <RoomAvatar className="size-11" /> : <PersonAvatar person={people[conversation.memberId]} showPresence className="size-11" />}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-baseline justify-between gap-2">
                    <span dir="auto" className="truncate text-[0.9375rem] font-semibold">
                        {nameOf(conversation)}
                    </span>
                    {last && <span className={cn('shrink-0 text-xs tabular-nums', hasUnread ? 'font-semibold text-brand-ink' : 'text-muted-foreground')}>{when.short(last)}</span>}
                </span>
                <span className="flex items-center justify-between gap-2">
                    <span dir="auto" className={cn('truncate text-[0.8125rem]', hasUnread ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                        {conversation.typing ? <span className="text-brand-ink">{t('teamChat.typing', { name: people[conversation.typing].name.split(' ')[0] })}</span> : preview}
                    </span>
                    {hasUnread && (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-cyan px-1.5 text-[0.6875rem] font-bold text-brand-navy">
                            <span className="sr-only">{t('teamChat.unread', { count: conversation.unread })}</span>
                            <span aria-hidden="true">{conversation.unread}</span>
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
function Conversation({ conversation, onBack, onClose, onSend }) {
    const { t } = useTranslation();
    const when = useWhen();
    const nameOf = useConversationName();
    const scrollRef = useRef(null);
    const isRoom = conversation.kind === 'room';
    const person = isRoom ? null : people[conversation.memberId];
    const typist = conversation.typing ? people[conversation.typing] : null;
    const name = nameOf(conversation);

    useLayoutEffect(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
    }, [conversation.messages.length, conversation.id]);

    let status;

    if (typist) {
        status = <span className="text-brand-ink">{t('teamChat.typing', { name: typist.name.split(' ')[0] })}</span>;
    } else if (isRoom) {
        status = t('teamChat.roomStatus', {
            members: t('common.members', { count: COMPANY_SIZE }),
            online: TEAM.filter((member) => member.presence === 'online').length,
        });
    } else if (person.presence === 'offline') {
        status = t('teamChat.lastSeen', { time: when.lastSeen(person.lastSeen) });
    } else {
        status = t(`teamChat.presence.${person.presence}`);
    }

    // Messages grouped by day; within a day, a run from one sender shows its name and face once.
    const days = [];

    conversation.messages.forEach((message, index) => {
        const previous = conversation.messages[index - 1];
        const next = conversation.messages[index + 1];

        if (!previous || previous.day !== message.day) {
            days.push({ day: message.day, messages: [] });
        }

        days.at(-1).messages.push({
            ...message,
            startsRun: !previous || previous.from !== message.from || previous.day !== message.day,
            endsRun: !next || next.from !== message.from || next.day !== message.day,
        });
    });

    return (
        <>
            <header className="flex shrink-0 items-center gap-2.5 border-b px-2.5 py-2.5">
                <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label={t('teamChat.back')}>
                    <ChevronLeftIcon className="rtl:rotate-180" />
                </Button>
                {isRoom ? <RoomAvatar /> : <PersonAvatar person={person} showPresence />}
                <div className="min-w-0 flex-1">
                    <h2 dir="auto" className="truncate font-heading text-[0.9375rem] font-semibold">
                        {name}
                    </h2>
                    <p className="truncate text-xs text-muted-foreground">{status}</p>
                </div>
                <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={t('teamChat.minimise')}>
                    <MinusIcon />
                </Button>
            </header>

            <div
                ref={scrollRef}
                className="flex flex-1 flex-col gap-1 overflow-y-auto bg-[color-mix(in_oklab,var(--muted)_70%,var(--popover))] px-3 py-4"
                aria-live="polite"
            >
                {conversation.messages.length === 0 && (
                    <div className="m-auto flex max-w-64 flex-col items-center gap-3 text-center">
                        <PersonAvatar person={person} className="size-16" />
                        <div>
                            <p className="font-heading font-semibold">{t('teamChat.startTitle', { name: person.name.split(' ')[0] })}</p>
                            <p className="mt-1 text-[0.8125rem] text-muted-foreground">{t('teamChat.startHint')}</p>
                        </div>
                    </div>
                )}

                {days.map((group) => (
                    <div key={group.day} className="flex flex-col gap-1">
                        <div className="sticky top-0 z-10 my-2 flex justify-center">
                            <span className="rounded-full bg-popover px-3 py-1 text-[0.6875rem] font-semibold text-muted-foreground shadow-xs ring-1 ring-foreground/[0.06]">
                                {when.long(group.day)}
                            </span>
                        </div>
                        {group.messages.map((message) => (
                            <MessageBubble key={message.id} message={message} isRoom={isRoom} />
                        ))}
                    </div>
                ))}

                {typist && (
                    <div className="mt-2 flex items-end gap-2">
                        <PersonAvatar person={typist} className="size-7" />
                        <div className="flex h-9 items-center gap-1 rounded-2xl rounded-es-md bg-card px-3.5 shadow-xs ring-1 ring-foreground/[0.07]">
                            {[0, 150, 300].map((delay) => (
                                <span
                                    key={delay}
                                    aria-hidden="true"
                                    style={{ animationDelay: `${delay}ms` }}
                                    className="size-1.5 rounded-full bg-muted-foreground/60 motion-safe:animate-bounce"
                                />
                            ))}
                            <span className="sr-only">{t('teamChat.typing', { name: typist.name })}</span>
                        </div>
                    </div>
                )}
            </div>

            <Composer
                key={conversation.id}
                placeholder={isRoom ? t('teamChat.placeholderRoom') : t('teamChat.placeholder', { name: person.name.split(' ')[0] })}
                onSend={onSend}
            />
        </>
    );
}

function MessageBubble({ message, isRoom }) {
    const { t } = useTranslation();
    const isMine = message.from === 'me';
    const sender = isMine ? null : people[message.from];
    const Ticks = message.status === 'sent' ? CheckIcon : CheckCheckIcon;

    return (
        <div className={cn('flex items-end gap-2', message.startsRun && 'mt-2', isMine && 'flex-row-reverse')}>
            {isRoom && !isMine && (message.endsRun ? <PersonAvatar person={sender} className="size-7" /> : <span aria-hidden="true" className="w-7 shrink-0" />)}

            <div className={cn('flex max-w-[80%] min-w-0 flex-col gap-1', isMine ? 'items-end' : 'items-start')}>
                {isRoom && !isMine && message.startsRun && (
                    <span className={cn('px-1 text-xs font-semibold', NAME_TONES[sender.tone % NAME_TONES.length])}>{sender.name}</span>
                )}

                <div
                    className={cn(
                        'flex min-w-0 flex-col gap-2 rounded-2xl px-3.5 py-2 text-[0.875rem] leading-relaxed',
                        isMine
                            ? 'bg-linear-to-br from-[#0b4f8a] to-brand-navy text-white shadow-sm shadow-brand-navy/15 rtl:bg-linear-to-bl dark:from-[#0b5a99] dark:to-[#0a2f6b]'
                            : 'bg-card shadow-xs ring-1 ring-foreground/[0.07]',
                        isMine && message.endsRun && 'rounded-ee-md',
                        !isMine && message.endsRun && 'rounded-es-md',
                    )}
                >
                    {message.attachment && <Attachment attachment={message.attachment} isMine={isMine} />}
                    <p dir="auto" className="break-words whitespace-pre-wrap">
                        {message.text}
                        <span className={cn('float-end ms-3 mt-1.5 inline-flex items-center gap-1 text-[0.6875rem] leading-none tabular-nums', isMine ? 'text-white/60' : 'text-muted-foreground')}>
                            {message.time}
                            {isMine && (
                                <>
                                    <Ticks aria-hidden="true" className={cn('size-3.5', message.status === 'read' && 'text-brand-cyan')} />
                                    <span className="sr-only">{t(`teamChat.status.${message.status}`)}</span>
                                </>
                            )}
                        </span>
                    </p>
                </div>

                {message.reactions && (
                    <div className="-mt-2.5 flex gap-1 px-2">
                        {message.reactions.map((reaction) => (
                            <span
                                key={reaction.emoji}
                                className="flex h-6 items-center gap-1 rounded-full bg-popover px-2 text-xs shadow-xs ring-1 ring-foreground/[0.08]"
                            >
                                <span aria-hidden="true">{reaction.emoji}</span>
                                <span className="font-medium tabular-nums">{reaction.count}</span>
                            </span>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

function Attachment({ attachment, isMine }) {
    const { t } = useTranslation();
    const { icon: Icon, tone } = ATTACHMENTS[attachment.kind];

    return (
        <span className={cn('flex min-w-52 items-center gap-3 rounded-xl p-2 pe-3', isMine ? 'bg-white/10' : 'bg-muted')}>
            <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', isMine ? 'bg-white/15 text-white' : tone)}>
                <Icon className="size-[1.125rem]" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[0.8125rem] font-semibold">{attachment.name}</span>
                <span className={cn('text-xs', isMine ? 'text-white/60' : 'text-muted-foreground')}>{attachment.size}</span>
            </span>
            <DownloadIcon aria-label={t('teamChat.download', { name: attachment.name })} className={cn('size-4 shrink-0', isMine ? 'text-white/70' : 'text-muted-foreground')} />
        </span>
    );
}

/**
 * The box to write a message in: Enter sends, Shift+Enter starts a new line.
 */
function Composer({ placeholder, onSend }) {
    const { t } = useTranslation();
    const [text, setText] = useState('');

    const submit = (event) => {
        event.preventDefault();

        if (text.trim() === '') {
            return;
        }

        onSend(text.trim());
        setText('');
    };

    return (
        <form onSubmit={submit} className="flex shrink-0 items-end gap-2 border-t bg-popover p-3">
            <Button type="button" variant="ghost" size="icon-sm" className="mb-1 text-muted-foreground" aria-label={t('teamChat.attach')}>
                <PaperclipIcon />
            </Button>
            <div className="flex min-w-0 flex-1 items-end gap-1 rounded-[1.25rem] bg-muted py-1.5 ps-3.5 pe-1.5 transition-shadow focus-within:ring-2 focus-within:ring-ring/50">
                <textarea
                    data-autofocus
                    rows={1}
                    dir="auto"
                    value={text}
                    aria-label={placeholder}
                    placeholder={placeholder}
                    onChange={(event) => setText(event.target.value)}
                    onKeyDown={(event) => event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && submit(event)}
                    className="field-sizing-content max-h-28 min-h-7 min-w-0 flex-1 resize-none border-0 bg-transparent px-0 py-1 text-sm placeholder:text-muted-foreground focus:ring-0 focus:outline-none"
                />
                <Button type="button" variant="ghost" size="icon-xs" className="rounded-full text-muted-foreground" aria-label={t('teamChat.emoji')}>
                    <SmileIcon />
                </Button>
            </div>
            <Button
                type="submit"
                size="icon"
                disabled={text.trim() === ''}
                aria-label={t('teamChat.send')}
                className="mb-0.5 rounded-full bg-brand-gradient text-white [--sheen:rgb(255_255_255/0.5)] shadow-md shadow-brand-navy/20 hover:bg-brand-gradient disabled:opacity-40 rtl:bg-linear-to-l"
            >
                <SendHorizontalIcon className="rtl:-scale-x-100" />
            </Button>
        </form>
    );
}

/**
 * Picking someone to write to: everyone at the company, online first.
 */
function NewMessage({ onPick, onBack, onClose }) {
    const { t } = useTranslation();
    const when = useWhen();
    const [query, setQuery] = useState('');
    const order = { online: 0, away: 1, offline: 2 };
    const needle = query.trim().toLocaleLowerCase();
    const matches = TEAM.filter((person) => needle === '' || `${person.name} ${person.role}`.toLocaleLowerCase().includes(needle)).sort(
        (a, b) => order[a.presence] - order[b.presence] || a.name.localeCompare(b.name),
    );

    return (
        <>
            <header className="flex shrink-0 items-center gap-2.5 border-b px-2.5 py-2.5">
                <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label={t('teamChat.back')}>
                    <ChevronLeftIcon className="rtl:rotate-180" />
                </Button>
                <h2 className="min-w-0 flex-1 truncate font-heading text-[0.9375rem] font-semibold">{t('teamChat.newMessage')}</h2>
                <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={t('teamChat.minimise')}>
                    <MinusIcon />
                </Button>
            </header>

            <div className="shrink-0 px-3 pt-3">
                <label className="flex h-10 items-center gap-2 rounded-xl bg-muted px-3 transition-shadow focus-within:ring-2 focus-within:ring-ring/50">
                    <SearchIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    <span className="sr-only">{t('teamChat.findPerson')}</span>
                    <input
                        data-autofocus
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={t('teamChat.findPerson')}
                        className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm placeholder:text-muted-foreground focus:ring-0 focus:outline-none"
                    />
                </label>
            </div>

            <div className="flex-1 overflow-y-auto px-2 pt-2 pb-3">
                <ListLabel>{t('teamChat.people')}</ListLabel>
                {matches.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('teamChat.noMatches', { query: query.trim() })}</p>}
                {matches.map((person) => (
                    <button
                        key={person.id}
                        type="button"
                        onClick={() => onPick(person.id)}
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-start transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                        <PersonAvatar person={person} showPresence />
                        <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-[0.9375rem] font-semibold">{person.name}</span>
                            <span className="truncate text-[0.8125rem] text-muted-foreground">{person.role}</span>
                        </span>
                        <span className={cn('shrink-0 text-xs', person.presence === 'online' ? 'font-medium text-success' : 'text-muted-foreground')}>
                            {person.presence === 'offline' ? when.lastSeen(person.lastSeen) : t(`teamChat.presence.${person.presence}`)}
                        </span>
                    </button>
                ))}
            </div>
        </>
    );
}
