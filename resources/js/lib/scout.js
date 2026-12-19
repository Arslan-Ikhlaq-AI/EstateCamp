/**
 * The browser tab Scout, the AI assistant, opens in. Everything that opens
 * Scout names the same tab, so opening it again brings that tab back
 * instead of stacking up new ones.
 */
export const SCOUT_TAB = 'estatecamp-scout';

const ASKED_KEY = 'estatecamp.assistant.asked';

/**
 * Notes that the user sent this question from a box outside Scout's page,
 * so Scout answers it as soon as it opens.
 */
export function markAsked(question) {
    try {
        localStorage.setItem(ASKED_KEY, question);
    } catch {
        // Without storage the question still arrives, written in and ready to send.
    }
}

/**
 * Whether the question Scout was opened with was sent by the user, checked
 * once. A question that only came in a link is written in but never sent,
 * so a link from someone else cannot make Scout act.
 */
export function takeAsked(question) {
    try {
        const asked = localStorage.getItem(ASKED_KEY);
        localStorage.removeItem(ASKED_KEY);

        return question !== '' && asked === question;
    } catch {
        return false;
    }
}
