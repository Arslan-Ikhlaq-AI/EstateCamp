import LanguageMenu from '@/Components/LanguageMenu';
import ScoutMark from '@/Components/ScoutMark';
import ThemeMenu from '@/Components/ThemeMenu';
import UserMenu from '@/Components/UserMenu';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { useAppearanceClass } from '@/hooks/use-appearance';
import { useIsMobile } from '@/hooks/use-mobile';
import { useStoredState } from '@/hooks/use-stored-state';
import { useLocaleAttributes, useTranslation } from '@/hooks/use-translation';
import { takeAsked } from '@/lib/scout';
import { askScout, deleteChat, openChat, pinChat, rateAnswer } from '@/lib/scout-chat';
import { cn } from '@/lib/utils';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { ArrowLeftIcon, ArrowUpRightIcon, ChartSplineIcon, DoorOpenIcon, FileSignatureIcon, PanelLeftOpenIcon, PlugZapIcon, ShieldCheckIcon, SquarePenIcon, WalletCardsIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ChatHistory from './Partials/ChatHistory';
import { AssistantMessage, FailedMessage, UserMessage, WorkingMessage } from './Partials/ChatMessage';
import Composer from './Partials/Composer';
import ServerDialog from './Partials/ServerDialog';

const STARTERS = {
    ask: { icon: DoorOpenIcon, tone: 'bg-brand-cyan/12 text-brand-ink' },
    create: { icon: FileSignatureIcon, tone: 'bg-primary/10 text-primary dark:bg-primary/15 dark:text-brand-ink' },
    analyse: { icon: ChartSplineIcon, tone: 'bg-violet-500/12 text-violet-600 dark:text-violet-400' },
    remind: { icon: WalletCardsIcon, tone: 'bg-gold/20 text-gold-ink' },
};

function greetingKey(hour) {
    if (hour < 12) {
        return 'dashboard.greeting.morning';
    }

    return hour < 17 ? 'dashboard.greeting.afternoon' : 'dashboard.greeting.evening';
}

/**
 * `?chat=` opens a past chat and `?prompt=` starts a new one with the
 * question written in, sent at once when the user asked it on the dashboard.
 */
const startingPoint = (chats) => {
    const params = new URLSearchParams(window.location.search);
    const chat = params.get('chat');
    const prompt = (params.get('prompt') ?? '').trim();
    const isAsked = takeAsked(prompt);

    return {
        chatId: chats.some((one) => one.id === chat) ? chat : null,
        question: isAsked ? prompt : null,
        draft: isAsked ? '' : prompt,
    };
};

/**
 * Scout, the company's AI assistant, on a page of its own: the user's past
 * chats in the navy side panel, the conversation in the middle and the box
 * to write in below it. Scout answers from the company's records through its
 * MCP server, and can fill in a quotation or a contract for the user to
 * check and save; it saves nothing itself.
 *
 * `live` is the question being answered: its chat (null until the server
 * has started one), the tools used and words written so far, and what went
 * wrong if it did. One question is answered at a time.
 */
export default function Index({ chats: savedChats, tools, questionsLeft: savedQuestionsLeft, server }) {
    useAppearanceClass();
    useLocaleAttributes();

    const { t, dir, isRtl } = useTranslation();
    const isMobile = useIsMobile();
    const scrollRef = useRef(null);
    const isAtEnd = useRef(true);
    const [start] = useState(() => startingPoint(savedChats));
    const [chats, setChats] = useState(savedChats);
    const [messages, setMessages] = useState({});
    const [activeId, setActiveId] = useState(start.chatId);
    const [live, setLive] = useState(null);
    const [failedToOpen, setFailedToOpen] = useState(null);
    const [questionsLeft, setQuestionsLeft] = useState(savedQuestionsLeft);
    const [draft, setDraft] = useState(start.draft);
    const [deleting, setDeleting] = useState(null);
    const [isHistoryOpen, setHistoryOpen] = useStoredState('estatecamp.assistant.history', true, (value) => typeof value === 'boolean');
    const [isSheetOpen, setSheetOpen] = useState(false);
    const [isServerOpen, setServerOpen] = useState(false);

    const active = chats.find((chat) => chat.id === activeId) ?? null;
    const shown = messages[activeId] ?? null;
    const isLiveHere = live !== null && live.chatId === activeId;
    const isBusy = live !== null && live.problem === null;
    const isOpen = active !== null || isLiveHere;

    // A chat is read from the server when it is first opened.
    useEffect(() => {
        if (activeId === null || messages[activeId]) {
            return;
        }

        openChat(activeId)
            .then((answer) => setMessages((all) => ({ [activeId]: answer.messages, ...all })))
            .catch(() => setFailedToOpen(activeId));
    }, [activeId, failedToOpen]);

    // The chat being read stays open when the page is loaded again.
    useEffect(() => {
        window.history.replaceState(window.history.state, '', activeId ? route('assistant', { chat: activeId }) : route('assistant'));
    }, [activeId]);

    // With none left, coming back to the page asks again, as a new day may have started since.
    useEffect(() => {
        if (questionsLeft.count > 0) {
            return undefined;
        }

        const check = () => router.reload({ only: ['questionsLeft'], onSuccess: ({ props }) => setQuestionsLeft(props.questionsLeft) });

        window.addEventListener('focus', check);

        return () => window.removeEventListener('focus', check);
    }, [questionsLeft.count]);

    // A chat opens at its latest message, as chat apps do, and follows the answer being written unless the reader scrolled up.
    useLayoutEffect(() => {
        isAtEnd.current = true;
    }, [activeId, live?.question]);

    useLayoutEffect(() => {
        if (isAtEnd.current) {
            scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
        }
    }, [activeId, shown, live]);

    const noteScroll = ({ currentTarget: area }) => {
        isAtEnd.current = area.scrollHeight - area.scrollTop - area.clientHeight < 80;
    };

    const select = (id) => {
        setFailedToOpen(null);
        setActiveId(id);
        setSheetOpen(false);
    };

    const startNew = () => {
        setActiveId(null);
        setLive((current) => (current?.problem ? null : current));
        setDraft('');
        setSheetOpen(false);
    };

    const add = (chatId, ...added) => setMessages((all) => ({ ...all, [chatId]: [...(all[chatId] ?? []), ...added] }));

    const send = async (question) => {
        if (isBusy) {
            return;
        }

        let chatId = activeId;

        const change = (changes) => setLive((current) => ({ ...current, ...(typeof changes === 'function' ? changes(current) : changes) }));

        setLive({ chatId, question, text: '', tools: [], problem: null });

        try {
            await askScout({ question, chat: chatId }, (event) => {
                switch (event.type) {
                    case 'chat':
                        setChats((list) => [event.chat, ...list.filter((chat) => chat.id !== event.chat.id)]);

                        if (chatId === null) {
                            chatId = event.chat.id;
                            setMessages((all) => ({ ...all, [event.chat.id]: [] }));
                            // Unless another chat was opened meanwhile, the new one is the one being read.
                            setActiveId((current) => current ?? event.chat.id);
                            change({ chatId });
                        }

                        break;
                    case 'tool':
                        change(({ tools: used }) => ({ tools: [...used, event.name] }));
                        break;
                    case 'text':
                        change(({ text }) => ({ text: text + event.text }));
                        break;
                    case 'done':
                        add(chatId, { id: `${event.message.id}-question`, role: 'user', text: question }, event.message);
                        setLive(null);
                        break;
                    case 'error':
                        change({ problem: { reason: event.reason } });
                        break;
                    case 'left':
                        setQuestionsLeft(event.questions);
                        break;
                }
            });
        } catch (error) {
            change({ problem: { reason: error.reason ?? 'failed', told: error.told } });
        }
    };

    useEffect(() => {
        if (start.question) {
            send(start.question);
        }
    }, []);

    const togglePin = (chat) => {
        const mark = (isPinned) => setChats((list) => list.map((one) => (one.id === chat.id ? { ...one, isPinned } : one)));

        mark(!chat.isPinned);
        pinChat(chat.id, !chat.isPinned).catch(() => mark(chat.isPinned));
    };

    const rate = (messageId, rating) => {
        const mark = (value) => setMessages((all) => ({ ...all, [activeId]: all[activeId].map((message) => (message.id === messageId ? { ...message, rating: value } : message)) }));
        const before = shown.find((message) => message.id === messageId).rating;

        mark(rating);
        rateAnswer(activeId, messageId, rating).catch(() => mark(before));
    };

    const remove = async () => {
        const { chat } = deleting;

        setDeleting({ chat, isBusy: true });

        try {
            await deleteChat(chat.id);
            setChats((list) => list.filter((one) => one.id !== chat.id));
            setActiveId((current) => (current === chat.id ? null : current));
            setDeleting(null);
        } catch {
            setDeleting({ chat, hasFailed: true });
        }
    };

    const history = (
        <ChatHistory
            chats={chats}
            toolCount={tools.length}
            activeId={activeId}
            onSelect={select}
            onNew={startNew}
            onTogglePin={togglePin}
            onDelete={(chat) => setDeleting({ chat })}
            onCollapse={isMobile ? null : () => setHistoryOpen(false)}
            onOpenServer={() => setServerOpen(true)}
        />
    );

    const composer = { onSend: send, onOpenTools: () => setServerOpen(true), toolCount: tools.length, questionsLeft, isBusy: isBusy || (active !== null && shown === null) };
    const showHistoryButton = isMobile || !isHistoryOpen;

    return (
        <>
            <Head title={t('assistant.title')} />

            <div className="flex h-svh overflow-hidden bg-background text-foreground">
                <aside
                    aria-label={t('assistant.history.label')}
                    className={cn(
                        'hidden shrink-0 overflow-hidden border-e border-sidebar-border bg-sidebar bg-(image:--sidebar-image) text-sidebar-foreground transition-[width] duration-200 ease-out md:block',
                        isHistoryOpen ? 'w-72' : 'w-0 border-e-0',
                    )}
                >
                    <div className="h-full w-72">{history}</div>
                </aside>

                <Sheet open={isMobile && isSheetOpen} onOpenChange={setSheetOpen}>
                    <SheetContent
                        side={isRtl ? 'right' : 'left'}
                        dir={dir}
                        showCloseButton={false}
                        className="w-72 gap-0 bg-sidebar bg-(image:--sidebar-image) p-0 text-sidebar-foreground data-[side=left]:w-72 data-[side=right]:w-72"
                    >
                        <SheetHeader className="sr-only">
                            <SheetTitle>{t('assistant.history.label')}</SheetTitle>
                            <SheetDescription>{t('assistant.history.description')}</SheetDescription>
                        </SheetHeader>
                        {history}
                    </SheetContent>
                </Sheet>

                <main className="flex min-w-0 flex-1 flex-col">
                    <header className="flex h-[4.25rem] shrink-0 items-center gap-2 border-b bg-background px-3 sm:px-5">
                        {/* First and boldest in the bar: Scout opens in a tab of its own, and this is the way back. */}
                        <Button variant="brand" size="lg" nativeButton={false} render={<Link href={route('dashboard')} />} className="rounded-full max-sm:size-10 max-sm:p-0">
                            <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
                            <span className="max-sm:sr-only">{t('assistant.backToApp')}</span>
                        </Button>
                        <Separator orientation="vertical" className="mx-1 hidden data-vertical:h-6 data-vertical:self-auto sm:block" />
                        {showHistoryButton && (
                            <>
                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    onClick={() => (isMobile ? setSheetOpen(true) : setHistoryOpen(true))}
                                    aria-label={t('assistant.history.show')}
                                    className="text-muted-foreground"
                                >
                                    <PanelLeftOpenIcon className="rtl:-scale-x-100" />
                                </Button>
                                <Button variant="ghost" size="icon-sm" onClick={startNew} aria-label={t('assistant.newChat')} className="text-muted-foreground">
                                    <SquarePenIcon />
                                </Button>
                                <Separator orientation="vertical" className="mx-1 hidden data-vertical:h-6 data-vertical:self-auto sm:block" />
                            </>
                        )}

                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            {!isOpen && <ScoutMark className="hidden size-7 rounded-lg sm:inline-flex" />}
                            <h1 dir="auto" className="truncate font-heading text-[0.9375rem] font-semibold">
                                {active?.title ?? t('assistant.title')}
                            </h1>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                            <Button variant="outline" size="sm" onClick={() => setServerOpen(true)} className="hidden md:inline-flex">
                                <span aria-hidden="true" className="size-2 rounded-full bg-success ring-3 ring-success/20" />
                                {t('assistant.mcp.button')}
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => setServerOpen(true)} aria-label={t('assistant.mcp.button')} className="md:hidden">
                                <PlugZapIcon />
                            </Button>
                            <div className="flex items-center gap-0.5">
                                <LanguageMenu />
                                <ThemeMenu />
                            </div>
                            <Separator orientation="vertical" className="mx-1 hidden data-vertical:h-6 data-vertical:self-auto sm:block" />
                            <UserMenu />
                        </div>
                    </header>

                    <div ref={scrollRef} onScroll={noteScroll} className="flex-1 overflow-y-auto">
                        {isOpen ? (
                            <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10 xl:max-w-4xl">
                                {active && !shown && (
                                    <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                                        {failedToOpen === activeId ? (
                                            <>
                                                {t('assistant.problems.notOpened')}
                                                <Button variant="outline" size="sm" onClick={() => setFailedToOpen(null)}>
                                                    {t('assistant.problems.retry')}
                                                </Button>
                                            </>
                                        ) : (
                                            <>
                                                <Spinner />
                                                {t('assistant.opening')}
                                            </>
                                        )}
                                    </p>
                                )}
                                {shown?.map((message) =>
                                    message.role === 'user' ? <UserMessage key={message.id} text={message.text} /> : <AssistantMessage key={message.id} message={message} onRate={rate} />,
                                )}
                                {isLiveHere && (
                                    <>
                                        <UserMessage text={live.question} />
                                        {live.problem ? <FailedMessage {...live.problem} onRetry={() => send(live.question)} /> : <WorkingMessage text={live.text} tools={live.tools} />}
                                    </>
                                )}
                            </div>
                        ) : (
                            <Welcome draft={draft} onDraftChange={setDraft} composer={composer} />
                        )}
                    </div>

                    {isOpen && (
                        <div className="shrink-0 px-4 pt-1 pb-4 sm:px-6">
                            <div className="mx-auto max-w-3xl xl:max-w-4xl">
                                <Composer value={draft} onChange={setDraft} {...composer} />
                                <p className="mt-2.5 text-center text-xs text-muted-foreground">{t('assistant.disclaimer')}</p>
                            </div>
                        </div>
                    )}
                </main>
            </div>

            <ServerDialog open={isServerOpen} onOpenChange={setServerOpen} tools={tools} server={server} />

            <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>{t('assistant.history.deleteTitle')}</DialogTitle>
                        <DialogDescription>{t('assistant.history.deleteHint', { title: deleting?.chat.title ?? '' })}</DialogDescription>
                    </DialogHeader>
                    {deleting?.hasFailed && <p className="text-sm text-destructive">{t('assistant.problems.notDeleted')}</p>}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleting(null)}>
                            {t('assistant.history.keep')}
                        </Button>
                        <Button variant="destructive" disabled={deleting?.isBusy} onClick={remove}>
                            {deleting?.isBusy && <Spinner data-icon="inline-start" />}
                            {t('assistant.history.delete')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

/**
 * A new chat: a greeting, the box to write in and four questions to start
 * with, each asked as soon as it is chosen.
 */
function Welcome({ draft, onDraftChange, composer }) {
    const { t } = useTranslation();
    const { auth } = usePage().props;
    const firstName = auth.user.name.split(/\s+/)[0];
    const [before, after] = t(greetingKey(new Date().getHours()), { name: '\u0000' }).split('\u0000');

    return (
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center px-4 py-10 sm:px-6 sm:py-14">
            <div className="flex flex-col items-center text-center motion-safe:animate-enter">
                <ScoutMark className="size-16 rounded-2xl shadow-xl shadow-brand-navy/25" />
                <h2 className="mt-6 font-heading text-3xl font-bold tracking-tight sm:text-[2.5rem] sm:leading-tight">
                    {before}
                    <span className="bg-linear-to-r from-brand-cyan to-brand-navy bg-clip-text text-transparent dark:to-brand-sun rtl:bg-linear-to-l">{firstName}</span>
                    {after}
                </h2>
                <p className="mt-3 max-w-xl text-base text-pretty text-muted-foreground sm:text-lg">{t('assistant.welcome', { company: auth.company?.name ?? '' })}</p>
            </div>

            <Composer value={draft} onChange={onDraftChange} {...composer} autoFocus className="mt-9" />

            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {Object.entries(STARTERS).map(([key, { icon: Icon, tone }]) => {
                    const prompt = t(`assistant.starters.${key}.prompt`);

                    return (
                        <li key={key}>
                            <button
                                type="button"
                                disabled={composer.isBusy || composer.questionsLeft.count === 0}
                                onClick={() => composer.onSend(prompt)}
                                className="group/starter flex h-full w-full items-start gap-3.5 rounded-2xl border bg-card p-4 text-start shadow-(--card-shadow) transition-[translate,box-shadow,border-color] duration-200 outline-none hover:-translate-y-0.5 hover:border-brand-cyan/40 hover:shadow-(--overlay-shadow) focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:hover:translate-y-0"
                            >
                                <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', tone)}>
                                    <Icon className="size-5" />
                                </span>
                                <span className="flex min-w-0 flex-1 flex-col gap-1">
                                    <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{t(`assistant.starters.${key}.label`)}</span>
                                    <span className="text-[0.9375rem] font-medium text-pretty">{prompt}</span>
                                </span>
                                <ArrowUpRightIcon className="size-4 shrink-0 text-brand-ink opacity-0 transition-opacity group-hover/starter:opacity-100 group-focus-visible/starter:opacity-100 rtl:-scale-x-100" />
                            </button>
                        </li>
                    );
                })}
            </ul>

            <p className="mt-8 flex items-start justify-center gap-2 text-center text-[0.8125rem] text-pretty text-muted-foreground">
                <ShieldCheckIcon className="mt-px size-4 shrink-0 text-success" />
                {t('assistant.safety')}
            </p>
        </div>
    );
}
