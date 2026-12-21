import { router } from '@inertiajs/react';
import axios from 'axios';
import { useSyncExternalStore } from 'react';

/**
 * The team chat as this browser knows it: the people, the conversations and
 * their messages, kept here so they survive moving between pages. A
 * conversation ("thread") is named "room" for the company's room, or by the
 * colleague's id.
 *
 * News arrives live over Reverb. While that connection is down, or was never
 * set up, the server is asked every few seconds instead.
 */
export const ROOM = 'room';

const POLL_EVERY = 8_000;
const TYPING_SHOWN_FOR = 4_000;
const TYPING_TOLD_EVERY = 2_500;
const RETRY_AFTER = 3_000;
const MAX_RETRIES = 5;

// The window starts closed on every sign-in and page load, and opens only when the user opens it.
const EMPTY = { isOpen: false, openId: null, status: 'idle', me: null, people: {}, threads: {}, online: [] };
const EMPTY_THREAD = { last: null, unread: 0, readByOther: 0, messages: null, hasMore: false, isLoadingMore: false, hasFailed: false, typing: null };

let state = EMPTY;
let session = null;
let sentCount = 0;

const listeners = new Set();

function update(changes) {
    state = { ...state, ...changes };
    listeners.forEach((listener) => listener());
}

function updateThread(id, change) {
    const thread = state.threads[id] ?? EMPTY_THREAD;

    update({ threads: { ...state.threads, [id]: { ...thread, ...(typeof change === 'function' ? change(thread) : change) } } });
}

function subscribe(listener) {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

/** Everything the chat window shows. */
export function useChat() {
    return useSyncExternalStore(subscribe, () => state);
}

/** Opens the window, or puts it away; it stays so while moving between pages. */
export const setOpen = (isOpen) => update({ isOpen });

/** Shows a conversation in the window, or the list when `id` is null. */
export const showThread = (id) => update({ openId: id });

export const threadOf = (chat, id) => chat.threads[id] ?? EMPTY_THREAD;

/** Asks the server, refusing a sign-in page sent in place of an answer once the sign-in has ended. */
async function ask(method, url, data) {
    const response = await axios({ method, url, data, headers: { Accept: 'application/json' } });

    if (typeof response.data === 'string' && response.data !== '') {
        throw new Error('Signed out');
    }

    return response.data;
}

/**
 * Tries `load` again shortly after a passing failure, such as a dropped
 * connection. False when the server refused it or it failed too often.
 */
function retrySoon(current, key, error, load) {
    const tries = current.retries[key] ?? 0;

    if (tries >= MAX_RETRIES || [401, 403, 404].includes(error.response?.status)) {
        current.retries[key] = 0;

        return false;
    }

    current.retries[key] = tries + 1;
    setTimeout(() => session === current && load(), RETRY_AFTER);

    return true;
}

/** Saved messages by id, each once, then those still on their way. */
function merge(...lists) {
    const saved = new Map();
    const waiting = [];

    lists.flat().forEach((message) => (message.status ? waiting.push(message) : saved.set(message.id, message)));

    return [...[...saved.values()].sort((a, b) => a.id - b.id), ...waiting];
}

/** The conversation a live event belongs to, from this user's side. */
const threadIdOf = ({ userId, toUserId }) => (toUserId === null ? ROOM : userId === session.userId ? toUserId : userId);

/**
 * Opens the chat for the signed-in user. `config` is the page's `chat` prop.
 * Asking again for the same person changes nothing.
 */
export function startChat(config) {
    if (session && isSameSession(config)) {
        return;
    }

    stopChat();

    session = { ...config, isLive: false, retries: {}, typingTimers: {}, toldTypingAt: 0 };
    update({ ...EMPTY, status: 'loading', me: config.userId });
    refresh();

    session.poll = setInterval(() => !session.isLive && document.visibilityState === 'visible' && refresh(), POLL_EVERY);

    if (config.socket) {
        connect(session);
    }
}

/** Closes the connection and forgets everything, so the next person to sign in here sees none of it. */
export function stopChat() {
    if (!session) {
        return;
    }

    clearInterval(session.poll);
    Object.values(session.typingTimers).forEach(clearTimeout);
    session.echo?.disconnect();
    session = null;
    update(EMPTY);
}

const isSameSession = (config) => config?.userId === session.userId && config?.companyId === session.companyId;

// Coming back to this tab: someone else may have signed in on another one meanwhile.
document.addEventListener('visibilitychange', () => session && document.visibilityState === 'visible' && refresh());

// Signing out, or opening another company, ends the chat at once.
router.on('navigate', ({ detail }) => {
    if (session && !isSameSession(detail.page.props.chat)) {
        stopChat();
    }
});

async function connect(current) {
    const [{ default: Echo }, { default: Pusher }] = await Promise.all([import('laravel-echo'), import('pusher-js')]);

    // Signed out while the code was loading.
    if (session !== current) {
        return;
    }

    const isSecure = window.location.protocol === 'https:';

    current.echo = new Echo({
        broadcaster: 'reverb',
        Pusher,
        key: current.socket.key,
        wsHost: window.location.hostname,
        wsPort: current.socket.port,
        wssPort: current.socket.securePort,
        forceTLS: isSecure,
        enabledTransports: ['ws', 'wss'],
        authEndpoint: '/broadcasting/auth',
    });

    current.echo.connector.pusher.connection.bind('state_change', ({ current: now }) => {
        if (now !== 'connected' && session === current) {
            current.isLive = false;
            update({ online: [] });
        }
    });

    current.echo
        .private(`chat.user.${current.userId}`)
        .subscribed(() => {
            current.isLive = true;
            // Catches up on what was written before, or while the connection was down.
            refresh();
        })
        .listen('.message', receiveMessage)
        .listen('.read', receiveRead)
        .listen('.typing', receiveTyping);

    current.echo
        .join(`chat.company.${current.companyId}`)
        .here((people) => update({ online: people.map((person) => person.id) }))
        .joining((person) => update({ online: [...state.online.filter((id) => id !== person.id), person.id] }))
        .leaving((person) => update({ online: state.online.filter((id) => id !== person.id) }));
}

/** Reads the people and conversations again, and the new messages of those already opened. */
export async function refresh() {
    const current = session;

    try {
        const { me, people, threads } = await ask('get', route('chat.index'));

        if (session !== current) {
            return;
        }

        // Another person has signed in on another tab since this page opened: the chat is theirs now.
        if (!isSameSession(me)) {
            if (me.companyId === current.companyId) {
                startChat({ ...me, socket: current.socket });
            } else {
                stopChat();
                window.location.reload();
            }

            return;
        }

        const fresh = { ...state.threads };

        threads.forEach(({ id, ...thread }) => {
            const known = fresh[id] ?? EMPTY_THREAD;

            // A message that arrived live while the server was answering is newer than its answer.
            fresh[id] = known.last?.id > thread.last.id ? known : { ...known, ...thread };
        });

        update({ status: 'ready', people: Object.fromEntries(people.map((person) => [person.id, person])), threads: fresh });

        threads
            .filter(({ id, last }) => fresh[id].messages && !fresh[id].messages.some((message) => message.id === last.id))
            .forEach(({ id }) => loadMessages(id));
    } catch (error) {
        if (session !== current) {
            return;
        }

        // Signed out meanwhile: no use asking again.
        if ([401, 403].includes(error.response?.status)) {
            clearInterval(current.poll);
        }

        if (state.status === 'loading' && !retrySoon(current, 'list', error, refresh)) {
            update({ status: 'failed' });
        }
    }
}

/** Reads the latest messages of a conversation. */
export async function loadMessages(id) {
    const current = session;

    try {
        const { messages, hasMore } = await ask('get', route('chat.messages', id));

        if (session !== current) {
            return;
        }

        updateThread(id, (thread) => {
            const known = thread.messages ?? [];
            // After a long absence the latest page may not reach back to what is shown: start again from it.
            const joinsUp = !hasMore || known.some((message) => message.id === messages[0]?.id);

            current.retries[id] = 0;

            return joinsUp && known.length > 0
                ? { messages: merge(known, messages), hasFailed: false }
                : { messages: merge(known.filter((message) => message.status), messages), hasMore, hasFailed: false };
        });
    } catch (error) {
        if (session === current && !retrySoon(current, id, error, () => loadMessages(id))) {
            updateThread(id, { hasFailed: true });
        }
    }
}

/** Reads the messages before the first one shown. */
export async function loadEarlier(id) {
    const current = session;
    const first = threadOf(state, id).messages?.[0];

    if (!first || threadOf(state, id).isLoadingMore) {
        return;
    }

    updateThread(id, { isLoadingMore: true });

    try {
        const { messages, hasMore } = await ask('get', route('chat.messages', { thread: id, before: first.id }));

        if (session === current) {
            updateThread(id, (thread) => ({ messages: merge(messages, thread.messages), hasMore, isLoadingMore: false }));
        }
    } catch {
        if (session === current) {
            updateThread(id, { isLoadingMore: false });
        }
    }
}

/** Sends a message; it shows at once, and says so if it could not be sent. */
export function sendMessage(id, body) {
    sentCount += 1;
    deliver(id, { id: `new-${sentCount}`, userId: session.userId, body, sentAt: new Date().toISOString(), status: 'sending' });
}

/** Tries again to send a message that failed. */
export function resendMessage(id, message) {
    deliver(id, { ...message, sentAt: new Date().toISOString(), status: 'sending' });
}

async function deliver(id, message) {
    const current = session;
    const without = (messages) => (messages ?? []).filter((other) => other.id !== message.id);

    updateThread(id, (thread) => ({ messages: [...without(thread.messages), message] }));

    try {
        const saved = await ask('post', route('chat.store', id), { body: message.body });

        if (session === current) {
            session.toldTypingAt = 0;
            updateThread(id, (thread) => ({ messages: merge(without(thread.messages), [saved]), last: later(thread.last, saved) }));
        }
    } catch {
        if (session === current) {
            updateThread(id, (thread) => ({ messages: [...without(thread.messages), { ...message, status: 'failed' }] }));
        }
    }
}

const later = (a, b) => (a && a.id > b.id ? a : b);

/** Notes that everything in a conversation has been seen. */
export function markRead(id) {
    const { last, unread } = threadOf(state, id);

    if (last && unread > 0) {
        updateThread(id, { unread: 0 });
        ask('post', route('chat.read', id), { message_id: last.id }).catch(() => {});
    }
}

/** Lets the others know the user is typing, now and then while they are. */
export function tellTyping(id) {
    if (session?.isLive && Date.now() - session.toldTypingAt > TYPING_TOLD_EVERY) {
        session.toldTypingAt = Date.now();
        ask('post', route('chat.typing', id)).catch(() => {});
    }
}

function receiveMessage(message) {
    const id = threadIdOf(message);
    const isMine = message.userId === session.userId;
    const isNew = message.id > (threadOf(state, id).last?.id ?? 0);

    updateThread(id, (thread) => ({
        last: later(thread.last, message),
        unread: isMine || !isNew ? thread.unread : thread.unread + 1,
        messages: thread.messages && merge(thread.messages, [message]),
        typing: thread.typing === message.userId ? null : thread.typing,
    }));

    // Someone added to the company since this page opened.
    if (!state.people[message.userId]) {
        refresh();
    }
}

function receiveRead({ messageId, ...event }) {
    const id = threadIdOf(event);

    updateThread(
        id,
        event.userId === session.userId
            ? // Read on another of the user's devices.
              (thread) => ({ unread: (thread.last?.id ?? 0) <= messageId ? 0 : thread.unread })
            : (thread) => ({ readByOther: Math.max(thread.readByOther, messageId) }),
    );
}

function receiveTyping(event) {
    const current = session;
    const id = threadIdOf(event);

    updateThread(id, { typing: event.userId });
    clearTimeout(current.typingTimers[id]);
    current.typingTimers[id] = setTimeout(() => session === current && updateThread(id, { typing: null }), TYPING_SHOWN_FOR);
}
