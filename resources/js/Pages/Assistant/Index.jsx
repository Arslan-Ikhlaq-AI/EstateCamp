import LanguageMenu from '@/Components/LanguageMenu';
import ScoutMark from '@/Components/ScoutMark';
import ThemeMenu from '@/Components/ThemeMenu';
import UserMenu from '@/Components/UserMenu';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useAppearanceClass } from '@/hooks/use-appearance';
import { useIsMobile } from '@/hooks/use-mobile';
import { useStoredState } from '@/hooks/use-stored-state';
import { useLocaleAttributes, useTranslation } from '@/hooks/use-translation';
import { takeAsked } from '@/lib/scout';
import { cn } from '@/lib/utils';
import { Head, Link, usePage } from '@inertiajs/react';
import { ArrowLeftIcon, ArrowUpRightIcon, ChartSplineIcon, DoorOpenIcon, FileSignatureIcon, PanelLeftOpenIcon, PlugZapIcon, ShieldCheckIcon, SquarePenIcon, WalletCardsIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ChatHistory from './Partials/ChatHistory';
import { AssistantMessage, ThinkingMessage, UserMessage } from './Partials/ChatMessage';
import Composer from './Partials/Composer';
import { SAMPLE_CHATS, STARTERS } from './Partials/sample-chats';
import ServerDialog from './Partials/ServerDialog';

const STARTER_STYLES = {
    ask: { icon: DoorOpenIcon, tone: 'bg-brand-cyan/12 text-brand-ink' },
    create: { icon: FileSignatureIcon, tone: 'bg-primary/10 text-primary dark:bg-primary/15 dark:text-brand-ink' },
    analyse: { icon: ChartSplineIcon, tone: 'bg-violet-500/12 text-violet-600 dark:text-violet-400' },
    remind: { icon: WalletCardsIcon, tone: 'bg-gold/20 text-gold-ink' },
};

// How long the preview takes to "answer", so the working state can be seen.
const PREVIEW_DELAY = 1600;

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
const startingPoint = () => {
    const params = new URLSearchParams(window.location.search);
    const chat = params.get('chat');
    const prompt = (params.get('prompt') ?? '').trim();
    const isAsked = takeAsked(prompt);

    return {
        chatId: SAMPLE_CHATS.some((sample) => sample.id === chat) ? chat : null,
        question: isAsked ? prompt : null,
        draft: isAsked ? '' : prompt,
    };
};

/**
 * Scout, the company's AI assistant, on a page of its own: past chats in the
 * navy side panel, the conversation in the middle and the box to write in
 * below it. Scout answers from the company's records through its MCP server
 * and asks before it changes anything. A preview on sample chats: questions
 * get a placeholder answer until the server is connected.
 */
export default function Index() {
    useAppearanceClass();
    useLocaleAttributes();

    const { t, dir, isRtl } = useTranslation();
    const isMobile = useIsMobile();
    const scrollRef = useRef(null);
    const timerRef = useRef(null);
    const [start] = useState(startingPoint);
    const [chats, setChats] = useState(SAMPLE_CHATS);
    const [activeId, setActiveId] = useState(start.chatId);
    const [draft, setDraft] = useState(start.draft);
    const [pendingId, setPendingId] = useState(null);
    const [isHistoryOpen, setHistoryOpen] = useStoredState('estatecamp.assistant.history', true, (value) => typeof value === 'boolean');
    const [isSheetOpen, setSheetOpen] = useState(false);
    const [isServerOpen, setServerOpen] = useState(false);
    const { auth } = usePage().props;

    const active = chats.find((chat) => chat.id === activeId) ?? null;
    const isPending = pendingId !== null && pendingId === activeId;

    useEffect(() => () => clearTimeout(timerRef.current), []);

    // A chat opens at its latest message, as chat apps do; new messages scroll into view.
    useLayoutEffect(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
    }, [activeId]);

    useLayoutEffect(() => {
        if (isPending || active?.messages.at(-1)?.isPreview) {
            scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
        }
    }, [isPending, active?.messages.length]);

    const select = (id) => {
        setActiveId(id);
        setSheetOpen(false);
    };

    const startNew = () => {
        setActiveId(null);
        setDraft('');
        setSheetOpen(false);
    };

    const send = (text) => {
        const question = { role: 'user', text };
        let chatId = activeId;

        if (chatId === null) {
            chatId = `chat-${Date.now()}`;
            setChats((list) => [{ id: chatId, title: text.length > 60 ? `${text.slice(0, 57)}…` : text, group: 'today', messages: [question] }, ...list]);
            setActiveId(chatId);
        } else {
            setChats((list) => list.map((chat) => (chat.id === chatId ? { ...chat, messages: [...chat.messages, question] } : chat)));
        }

        setPendingId(chatId);
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
            const answer = {
                role: 'assistant',
                isPreview: true,
                tools: [{ name: 'records.search', summary: t('assistant.previewTool'), ms: 640 }],
                blocks: [{ type: 'text', text: t('assistant.previewReply', { company: auth.company?.name ?? '' }) }],
            };

            setChats((list) => list.map((chat) => (chat.id === chatId ? { ...chat, messages: [...chat.messages, answer] } : chat)));
            setPendingId(null);
        }, PREVIEW_DELAY);
    };

    useEffect(() => {
        if (start.question) {
            send(start.question);
        }
    }, []);

    const togglePin = (id) => setChats((list) => list.map((chat) => (chat.id === id ? { ...chat, pinned: !chat.pinned } : chat)));

    const remove = (id) => {
        setChats((list) => list.filter((chat) => chat.id !== id));

        if (id === activeId) {
            setActiveId(null);
        }
    };

    const history = (
        <ChatHistory
            chats={chats}
            activeId={activeId}
            onSelect={select}
            onNew={startNew}
            onTogglePin={togglePin}
            onDelete={remove}
            onCollapse={isMobile ? null : () => setHistoryOpen(false)}
            onOpenServer={() => setServerOpen(true)}
        />
    );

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
                            {!active && <ScoutMark className="hidden size-7 rounded-lg sm:inline-flex" />}
                            <h1 dir="auto" className="truncate font-heading text-[0.9375rem] font-semibold">
                                {active?.title ?? t('assistant.title')}
                            </h1>
                            <Badge variant="warning" className="hidden shrink-0 sm:inline-flex">
                                {t('assistant.preview')}
                            </Badge>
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

                    <div ref={scrollRef} className="flex-1 overflow-y-auto">
                        {active ? (
                            <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10 xl:max-w-4xl">
                                {active.messages.map((message, index) =>
                                    message.role === 'user' ? (
                                        <UserMessage key={index} text={message.text} />
                                    ) : (
                                        <AssistantMessage key={index} message={message} isLatest={index === active.messages.length - 1 && !isPending} onFollowUp={send} />
                                    ),
                                )}
                                {isPending && <ThinkingMessage />}
                            </div>
                        ) : (
                            <Welcome draft={draft} onDraftChange={setDraft} onSend={send} onOpenChat={select} />
                        )}
                    </div>

                    {active && (
                        <div className="shrink-0 px-4 pt-1 pb-4 sm:px-6">
                            <div className="mx-auto max-w-3xl xl:max-w-4xl">
                                <Composer value={draft} onChange={setDraft} onSend={send} isBusy={isPending} />
                                <p className="mt-2.5 text-center text-xs text-muted-foreground">{t('assistant.disclaimer')}</p>
                            </div>
                        </div>
                    )}
                </main>
            </div>

            <ServerDialog open={isServerOpen} onOpenChange={setServerOpen} />
        </>
    );
}

/**
 * A new chat: a greeting, the box to write in and four ways to start, each
 * opening a sample chat that shows what Scout would answer.
 */
function Welcome({ draft, onDraftChange, onSend, onOpenChat }) {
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

            <Composer value={draft} onChange={onDraftChange} onSend={onSend} autoFocus className="mt-9" />

            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {STARTERS.map((starter) => {
                    const { icon: Icon, tone } = STARTER_STYLES[starter.key];

                    return (
                        <li key={starter.key}>
                            <button
                                type="button"
                                onClick={() => onOpenChat(starter.chat)}
                                className="group/starter flex h-full w-full items-start gap-3.5 rounded-2xl border bg-card p-4 text-start shadow-(--card-shadow) transition-[translate,box-shadow,border-color] duration-200 outline-none hover:-translate-y-0.5 hover:border-brand-cyan/40 hover:shadow-(--overlay-shadow) focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:hover:translate-y-0"
                            >
                                <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', tone)}>
                                    <Icon className="size-5" />
                                </span>
                                <span className="flex min-w-0 flex-1 flex-col gap-1">
                                    <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{t(`assistant.starters.${starter.key}.label`)}</span>
                                    <span className="text-[0.9375rem] font-medium text-pretty">{t(`assistant.starters.${starter.key}.prompt`)}</span>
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
