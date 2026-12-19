import axios from 'axios';

/** Asks the server about a chat, refusing a sign-in page sent in place of an answer once the sign-in has ended. */
async function call(method, url, data) {
    const response = await axios({ method, url, data, headers: { Accept: 'application/json' } });

    if (typeof response.data === 'string') {
        throw new Error('Signed out');
    }

    return response.data;
}

export const openChat = (id) => call('get', route('assistant.chats.show', id));
export const pinChat = (id, pinned) => call('patch', route('assistant.chats.update', id), { pinned });
export const deleteChat = (id) => call('delete', route('assistant.chats.destroy', id));
export const rateAnswer = (chatId, messageId, rating) => call('put', route('assistant.chats.rate', [chatId, messageId]), { rating });
export const makeKey = (name) => call('post', route('assistant.keys.store'), { name });
export const deleteKey = (id) => call('delete', route('assistant.keys.destroy', id));

const csrfToken = () => decodeURIComponent(document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)?.[1] ?? '');

/**
 * Ask Scout, calling `onEvent` with each event as it arrives (see
 * AssistantController::ask). Resolves once the answer is finished. Throws
 * an error with a `reason` the page has words for, or a `told` message from
 * the server, such as no questions being left this month.
 */
export async function askScout({ question, chat }, onEvent) {
    const response = await fetch(route('assistant.ask'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-XSRF-TOKEN': csrfToken() },
        body: JSON.stringify({ question, chat }),
    });

    if (!response.ok || !response.headers.get('Content-Type')?.includes('text/event-stream')) {
        const answer = await response.json().catch(() => null);
        const isSignedOut = response.ok || response.status === 401 || response.status === 419;

        throw Object.assign(new Error('Not answered'), { reason: isSignedOut ? 'signedOut' : 'failed', told: response.status === 422 ? answer?.message : null });
    }

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let waiting = '';
    let isFinished = false;

    for (;;) {
        const { done, value } = await reader.read();

        if (done) {
            break;
        }

        const lines = (waiting + value).split('\n\n');
        waiting = lines.pop();

        lines
            .filter((line) => line.startsWith('data: '))
            .forEach((line) => {
                const event = JSON.parse(line.slice(6));

                isFinished ||= event.type === 'done' || event.type === 'error';
                onEvent(event);
            });
    }

    if (!isFinished) {
        throw Object.assign(new Error('Cut short'), { reason: 'failed' });
    }
}
