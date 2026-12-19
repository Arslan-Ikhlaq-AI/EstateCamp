/**
 * A quotation is a whole HTML page: the template its company gave for that
 * type of quotation, then edited for one customer. It is somebody's own
 * HTML, so it is only ever shown inside a frame where nothing in it can
 * run. These helpers make it safe for such a frame, find the blanks in it,
 * and turn the edited page back into HTML.
 */

/** The size, in CSS pixels, every quotation is laid out at: an A4 page at 96 dpi. */
export const PAGE_WIDTH = 794;
export const PAGE_HEIGHT = 1123;

/** What the frames showing a quotation may do: load the page as the app's own, and nothing else (no scripts). */
export const FRAME_SANDBOX = 'allow-same-origin';

/** Marks what the editor adds to a page for itself, which never goes into the saved quotation. */
export const EDITOR_ONLY = 'data-qe';

const GUARD = "script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

const REMOVED = 'script, noscript, iframe, frame, frameset, object, embed, applet, base, meta[http-equiv], link:not([rel~="stylesheet" i])';

const URL_ATTRIBUTES = ['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'background', 'data'];

const UNSAFE_URL = /^(javascript|vbscript|data:text\/html)/;

/** `{{client_name}}` in a template's text: a blank to fill in for each quotation. */
const BLANK = /\{\{\s*([\p{L}][\p{L}\p{N}_ -]{0,48}?)\s*\}\}/gu;

/**
 * Blanks that fill themselves in: today's date, the quotation's number, who
 * prepared it, and the name, phone and email of whoever it is for.
 */
export const READY_BLANKS = ['date', 'quotation_number', 'client_name', 'client_phone', 'client_email', 'prepared_by'];

const RECIPIENT_BLANKS = {
    name: ['client_name', 'customer_name', 'landlord_name', 'recipient_name'],
    phone: ['client_phone', 'customer_phone', 'landlord_phone', 'recipient_phone'],
    email: ['client_email', 'customer_email', 'landlord_email', 'recipient_email'],
};

/** Which of the recipient's details (`name`, `phone`, `email`) a blank follows, if any. */
export const recipientDetailOf = (key) => Object.keys(RECIPIENT_BLANKS).find((detail) => RECIPIENT_BLANKS[detail].includes(key)) ?? null;

/** The blanks that carry the recipient's `name`, `phone` or `email`. */
export const recipientBlanks = (detail) => RECIPIENT_BLANKS[detail];

/** The blanks that take the quotation's number and the name of who prepared it. */
export const NUMBER_BLANKS = ['quotation_number', 'quotation_no', 'reference'];
export const DATE_BLANKS = ['date', 'quotation_date', 'today'];
export const AUTHOR_BLANKS = ['prepared_by'];

/** A blank's name as it is kept: `Client name` and `client-name` are both `client_name`. */
export const blankKey = (name) => name.trim().toLowerCase().replace(/[\s-]+/g, '_');

/** A blank's name as people read it: `client_name` is "Client name". */
export const blankLabel = (key) => {
    const words = key.replaceAll('_', ' ');

    return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * Take out of a parsed page (or part of one) everything that could run or reach outside it:
 * scripts, frames, plug-ins, `on…` handlers and `javascript:` links. The
 * server does the same to what it stores.
 */
function clean(root) {
    root.querySelectorAll(REMOVED).forEach((node) => node.remove());

    root.querySelectorAll('*').forEach((element) => {
        [...element.attributes].forEach((attribute) => {
            const name = attribute.name.toLowerCase();
            // Browsers ignore spaces and control characters inside a link's scheme, so they are dropped before looking at it.
            const isUnsafeUrl = URL_ATTRIBUTES.includes(name) && UNSAFE_URL.test(attribute.value.replace(/[\s\u0000-\u001f]+/g, '').toLowerCase());

            if (name.startsWith('on') || name === 'srcdoc' || isUnsafeUrl) {
                element.removeAttribute(attribute.name);
            }
        });
    });
}

/**
 * Read HTML into a page that is not on screen, with nothing in it loaded or
 * run, and cleaned. A piece of HTML without `<html>` or `<body>` becomes a
 * whole page.
 */
export function parseHtml(html) {
    const doc = new DOMParser().parseFromString(html || '', 'text/html');

    clean(doc);

    return doc;
}

/**
 * The HTML to put in a frame's `srcdoc`: the page cleaned, and told by its
 * first line never to run a script, whatever is later typed or pasted into
 * it. A page only being read (`readOnly`) also has its links switched off,
 * so a click cannot take the frame to another website.
 */
export function frameHtml(html, { readOnly = false } = {}) {
    const doc = parseHtml(html);
    const guard = doc.createElement('meta');

    guard.setAttribute('http-equiv', 'Content-Security-Policy');
    guard.setAttribute('content', GUARD);
    guard.setAttribute(EDITOR_ONLY, '');
    doc.head.prepend(guard);

    if (readOnly) {
        const style = doc.createElement('style');

        style.setAttribute(EDITOR_ONLY, '');
        style.textContent = 'a, area { pointer-events: none !important; }';
        doc.head.append(style);
    }

    return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
}

/**
 * The page in a frame as HTML to save, without what the editor added for
 * itself (its styles, its marks on the chosen picture and blank) and
 * without anything unsafe typed or pasted into it since it was opened.
 */
export function serializeHtml(doc) {
    const root = doc.documentElement.cloneNode(true);

    root.querySelectorAll(`[${EDITOR_ONLY}]`).forEach((node) => node.remove());
    clean(root);
    root.querySelectorAll('*').forEach((element) => {
        [...element.attributes].forEach((attribute) => {
            if (attribute.name.startsWith(`${EDITOR_ONLY}-`) || attribute.name === 'contenteditable' || attribute.name === 'spellcheck') {
                element.removeAttribute(attribute.name);
            }
        });
    });

    return `<!DOCTYPE html>\n${root.outerHTML}`;
}

/** The text nodes of a page's body that people read, leaving out styles and the like. */
function textNodes(doc) {
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const nodes = [];

    while (walker.nextNode()) {
        if (!walker.currentNode.parentElement?.closest('style, script, textarea, title')) {
            nodes.push(walker.currentNode);
        }
    }

    return nodes;
}

/**
 * The blanks a template asks for (`{{client_name}}` in its text), each
 * once, in the order they first appear.
 *
 * @return {string[]}
 */
export function templateBlanks(html) {
    const doc = typeof html === 'string' ? parseHtml(html) : html;
    const keys = textNodes(doc).flatMap((node) => [...node.nodeValue.matchAll(BLANK)].map((match) => blankKey(match[1])));

    return [...new Set(keys)];
}

/**
 * Turn each `{{blank}}` in a page's text into a blank that is filled from
 * the form beside the page: a span that remembers its name, empty until
 * something is typed for it.
 */
export function wrapBlanks(doc) {
    textNodes(doc)
        .filter((node) => node.nodeValue.includes('{{') && !node.parentElement.closest('[data-qf]'))
        .forEach((node) => {
            const pieces = doc.createDocumentFragment();
            let from = 0;

            for (const match of node.nodeValue.matchAll(BLANK)) {
                const key = blankKey(match[1]);
                const blank = doc.createElement('span');

                blank.setAttribute('data-qf', key);
                blank.setAttribute('data-qf-label', blankLabel(key));
                pieces.append(node.nodeValue.slice(from, match.index), blank);
                from = match.index + match[0].length;
            }

            if (from > 0) {
                pieces.append(node.nodeValue.slice(from));
                node.replaceWith(pieces);
            }
        });
}

/**
 * The blanks of a quotation being edited, each once, with what is filled in.
 *
 * @return {{ key: string, label: string, value: string }[]}
 */
export function readBlanks(doc) {
    const blanks = new Map();

    doc.querySelectorAll('[data-qf]').forEach((blank) => {
        const key = blank.getAttribute('data-qf');

        if (!blanks.has(key)) {
            blanks.set(key, { key, label: blank.getAttribute('data-qf-label') || blankLabel(key), value: blank.textContent });
        }
    });

    return [...blanks.values()];
}

/** Write `value` into every place a blank appears in the page. */
export function fillBlank(doc, key, value) {
    doc.querySelectorAll('[data-qf]').forEach((blank) => {
        if (blank.getAttribute('data-qf') === key && blank.textContent !== value) {
            blank.textContent = value;
        }
    });
}
