import { EDITOR_ONLY, FRAME_SANDBOX, PAGE_HEIGHT, PAGE_WIDTH, frameHtml } from './quotation-html';

/**
 * Makes the PDF of a quotation in the browser, so it looks exactly as the
 * page does on screen whatever HTML and CSS its template uses: the page is
 * laid out at A4 width in a hidden frame, the browser itself draws each A4
 * page of it as a picture, and the pictures become the pages of a PDF. The
 * server never has to open anybody's HTML. The text of such a PDF cannot be
 * selected, as it is a picture of the page. The same pictures go into the
 * body of the email a quotation is sent with: mail programs show ordinary
 * web HTML poorly or not at all, and a picture looks the same in all of them.
 */

/** Pixels drawn per CSS pixel: sharp when printed or zoomed, without a heavy file. */
const SCALE = 2;

/** An A4 page in PDF points, and the size of the picture that fills it. */
const A4_PORTRAIT = { width: 595.28, height: 841.89, pixelWidth: PAGE_WIDTH * SCALE, pixelHeight: PAGE_HEIGHT * SCALE };

const JPEG_QUALITY = 0.92;
const MAX_PAGES = 40;

/** The most pages shown inside an email; a longer quotation goes on in its PDF. */
export const MAX_EMAIL_PAGES = 10;

/** White left under a page's last line in an email, in CSS pixels. */
const EMAIL_PAGE_FOOT = 32;

const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
const CSS_IMPORT = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)[^;]*;/g;

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Open the quotation in a frame nobody sees, one A4 page wide and tall,
 * and wait until its pictures and fonts are in.
 */
async function openFrame(html) {
    const frame = document.createElement('iframe');

    frame.setAttribute('sandbox', FRAME_SANDBOX);
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px;border:0;visibility:hidden;pointer-events:none`;
    // A picture set to load only when scrolled to would never load off screen.
    frame.srcdoc = frameHtml(html).replace(/\sloading=(["']?)lazy\1/gi, '');

    await new Promise((resolve, reject) => {
        frame.onload = resolve;
        frame.onerror = reject;
        document.body.append(frame);
    });

    return frame;
}

const cache = new Map();

/** A file as a `data:` link, since a page drawn as a picture can load nothing from outside itself. */
function asDataUrl(url) {
    if (!cache.has(url)) {
        const isOwn = new URL(url, window.location.href).origin === window.location.origin;

        cache.set(
            url,
            fetch(url, { credentials: isOwn ? 'same-origin' : 'omit' })
                .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(`${response.status}`))))
                .then(
                    (blob) =>
                        new Promise((resolve, reject) => {
                            const reader = new FileReader();

                            reader.onload = () => resolve(reader.result);
                            reader.onerror = reject;
                            reader.readAsDataURL(blob);
                        }),
                ),
        );
    }

    return cache.get(url);
}

/** Put every picture and font a stylesheet points to inside it. One that cannot be fetched is left as it is. */
async function inlineCssUrls(css, base) {
    const links = [...new Set([...css.matchAll(CSS_URL)].map((match) => match[2].trim()).filter((link) => !link.startsWith('data:') && !link.startsWith('#')))];
    const inlined = new Map();

    await Promise.all(
        links.map(async (link) => {
            try {
                inlined.set(link, await asDataUrl(new URL(link, base).href));
            } catch {
                // Left pointing outside, where the picture of the page cannot reach: it stays blank there.
            }
        }),
    );

    return css.replace(CSS_URL, (whole, quote, link) => (inlined.has(link.trim()) ? `url("${inlined.get(link.trim())}")` : whole));
}

/** A stylesheet with the stylesheets it imports, and their pictures and fonts, written into it. */
async function inlineCss(css, base, depth = 0) {
    const imports = [...css.matchAll(CSS_IMPORT)];
    let result = css;

    for (const match of imports) {
        const link = new URL(match[2] ?? match[4], base).href;
        let imported = '';

        if (depth < 2) {
            try {
                imported = await inlineCss(await (await fetch(link, { credentials: 'omit' })).text(), link, depth + 1);
            } catch {
                imported = '';
            }
        }

        result = result.replace(match[0], imported);
    }

    return inlineCssUrls(result, base);
}

/**
 * Bring everything the page loads from elsewhere into the page itself:
 * pictures, stylesheets, and the pictures and fonts those use.
 *
 * @return {Promise<number>} how many pictures could not be fetched, and so would be missing from the PDF
 */
async function inlineResources(doc) {
    const base = doc.baseURI;
    let missing = 0;

    await Promise.all(
        [...doc.querySelectorAll('link[rel~="stylesheet" i][href]')].map(async (link) => {
            const style = doc.createElement('style');

            try {
                style.textContent = await inlineCss(await (await fetch(link.href, { credentials: 'omit' })).text(), link.href);
                link.replaceWith(style);
            } catch {
                link.remove();
            }
        }),
    );

    await Promise.all(
        [...doc.querySelectorAll('style')].map(async (style) => {
            style.textContent = await inlineCss(style.textContent, base);
        }),
    );

    await Promise.all(
        [...doc.querySelectorAll('[style*="url("]')].map(async (element) => {
            element.setAttribute('style', await inlineCssUrls(element.getAttribute('style'), base));
        }),
    );

    doc.querySelectorAll('picture > source').forEach((source) => source.remove());

    await Promise.all(
        [...doc.images].map(async (image) => {
            const source = image.currentSrc || image.src;

            image.removeAttribute('srcset');

            if (!source || source.startsWith('data:')) {
                return;
            }

            try {
                image.src = await asDataUrl(source);
                await image.decode().catch(() => {});
            } catch {
                // A picture that shows on screen but cannot be copied (kept on another website) would be a hole in the PDF.
                missing += image.naturalWidth > 0 ? 1 : 0;
            }
        }),
    );

    return missing;
}

/**
 * The boxes a page must not be cut through: each line of text, each picture
 * and table row, and anything its template asks to keep on one page.
 *
 * @return {[number, number][]} the top and bottom of each
 */
function unbreakableBoxes(doc) {
    const boxes = [];
    const add = (rect) => {
        if (rect.height > 0 && rect.height < PAGE_HEIGHT) {
            boxes.push([rect.top, rect.bottom]);
        }
    };
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const range = doc.createRange();

    while (walker.nextNode()) {
        if (walker.currentNode.nodeValue.trim()) {
            range.selectNodeContents(walker.currentNode);
            [...range.getClientRects()].forEach(add);
        }
    }

    doc.body.querySelectorAll('*').forEach((element) => {
        if (element.matches('img, svg, canvas, tr, hr') || doc.defaultView.getComputedStyle(element).breakInside.startsWith('avoid')) {
            add(element.getBoundingClientRect());
        }
    });

    return boxes;
}

/** Where the template itself starts a new page (`page-break-before` and `-after`). */
function forcedBreaks(doc) {
    const breaks = [];
    const starts = (value) => ['page', 'always', 'left', 'right'].includes(value);

    doc.body.querySelectorAll('*').forEach((element) => {
        const style = doc.defaultView.getComputedStyle(element);

        if (starts(style.breakBefore)) {
            breaks.push(element.getBoundingClientRect().top);
        }

        if (starts(style.breakAfter)) {
            breaks.push(element.getBoundingClientRect().bottom);
        }
    });

    return breaks.sort((a, b) => a - b);
}

/**
 * Where each page of the PDF starts, down a page `height` pixels long: a
 * page is an A4 high at most, and ends early rather than cut a line of
 * text, a picture or a table row in two.
 */
function pageStarts(height, boxes, forced) {
    const starts = [0];

    while (starts.length < MAX_PAGES) {
        const start = starts.at(-1);
        let end = start + PAGE_HEIGHT;
        const forcedEnd = forced.find((y) => y > start + 1 && y <= end);

        if (forcedEnd !== undefined) {
            end = forcedEnd;
        } else if (end < height) {
            for (let pass = 0; pass < 25; pass++) {
                const cut = boxes.filter(([top, bottom]) => top < end - 0.5 && bottom > end + 0.5 && top > start + 1);

                if (cut.length === 0) {
                    break;
                }

                end = Math.min(...cut.map(([top]) => top));
            }

            // Nothing sensible to end the page on: cut it straight rather than leave it half empty.
            if (end - start < PAGE_HEIGHT * 0.4) {
                end = start + PAGE_HEIGHT;
            }
        }

        if (end >= height - 1) {
            break;
        }

        starts.push(Math.floor(end));
    }

    return starts;
}

/** The colour behind the page, which a real page spreads to its edges. */
function pageBackground(doc) {
    const view = doc.defaultView;
    const isClear = (colour) => colour === 'transparent' || /rgba\(.*,\s*0\)$/.test(colour);
    const ofPage = view.getComputedStyle(doc.documentElement).backgroundColor;
    const ofBody = view.getComputedStyle(doc.body).backgroundColor;

    return !isClear(ofPage) ? ofPage : !isClear(ofBody) ? ofBody : '#ffffff';
}

export function loadImage(source) {
    return new Promise((resolve, reject) => {
        const image = new Image();

        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('The page could not be drawn.'));
        image.src = source;
    });
}

/** Whether a drawn page shows nothing at all: one flat colour from edge to edge. */
function isBlank(context, width, height) {
    const { data } = context.getImageData(0, 0, width, height);

    for (let i = 4; i < data.length; i += 16) {
        if (Math.abs(data[i] - data[0]) > 3 || Math.abs(data[i + 1] - data[1]) > 3 || Math.abs(data[i + 2] - data[2]) > 3) {
            return false;
        }
    }

    return true;
}

/**
 * How far down a drawn page its last mark is, in canvas pixels: everything
 * under it is the colour of the page's bottom corner, or 0 for an empty page.
 */
function inkBottom(context, width, height) {
    const { data } = context.getImageData(0, 0, width, height);
    const corner = (height - 1) * width * 4;

    for (let y = height - 1; y >= 0; y--) {
        for (let x = 0; x < width; x += 3) {
            const i = (y * width + x) * 4;

            if (Math.abs(data[i] - data[corner]) > 6 || Math.abs(data[i + 1] - data[corner + 1]) > 6 || Math.abs(data[i + 2] - data[corner + 2]) > 6) {
                return y + 1;
            }
        }
    }

    return 0;
}

/**
 * A drawn page as a picture for the body of an email: the page down to its
 * last line, without the empty paper under it, so the pages follow one
 * another like one long quotation. Null for an empty page.
 *
 * @return {Promise<Blob|null>}
 */
async function emailPicture(canvas, context) {
    const bottom = inkBottom(context, canvas.width, canvas.height);

    if (bottom === 0) {
        return null;
    }

    const cut = document.createElement('canvas');

    cut.width = canvas.width;
    cut.height = Math.min(canvas.height, bottom + EMAIL_PAGE_FOOT * SCALE);
    cut.getContext('2d').drawImage(canvas, 0, 0);

    return new Promise((resolve) => cut.toBlob(resolve, 'image/jpeg', 0.9));
}

/** Text as the bytes of a PDF, which is written one byte a character. */
function bytesOf(text) {
    const bytes = new Uint8Array(text.length);

    for (let i = 0; i < text.length; i++) {
        bytes[i] = text.charCodeAt(i) & 0xff;
    }

    return bytes;
}

/** A piece of text as PDF keeps it in any language: UTF-16 written in hex. */
function pdfText(text) {
    let hex = 'FEFF';

    for (let i = 0; i < text.length; i++) {
        hex += text.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
    }

    return `<${hex}>`;
}

/**
 * A PDF whose pages are each filled by a JPEG picture, on A4 unless
 * another `size` is given.
 *
 * @param {Uint8Array[]} pictures
 * @param {string} title
 * @param {{ width: number, height: number, pixelWidth: number, pixelHeight: number }} size the page in points, and its picture in pixels
 * @return {Blob}
 */
export function buildPdf(pictures, title, size = A4_PORTRAIT) {
    const parts = [];
    const offsets = [];
    let length = 0;

    const write = (data) => {
        const bytes = typeof data === 'string' ? bytesOf(data) : data;

        parts.push(bytes);
        length += bytes.length;
    };
    const object = (id, body, stream = null) => {
        offsets[id] = length;
        write(`${id} 0 obj\n${body}\n`);

        if (stream) {
            write('stream\n');
            write(stream);
            write('\nendstream\n');
        }

        write('endobj\n');
    };

    // Objects: 1 the catalog, 2 the list of pages, 3 the details, then a page, what it draws and its picture for each page.
    const pageId = (index) => 4 + index * 3;

    write('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    object(2, `<< /Type /Pages /Count ${pictures.length} /Kids [${pictures.map((picture, index) => `${pageId(index)} 0 R`).join(' ')}] >>`);
    object(3, `<< /Title ${pdfText(title)} /Producer ${pdfText('EstateCamp')} >>`);

    pictures.forEach((picture, index) => {
        const id = pageId(index);
        const draw = `q ${size.width} 0 0 ${size.height} 0 0 cm /Page Do Q`;

        object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size.width} ${size.height}] /Resources << /XObject << /Page ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
        object(id + 1, `<< /Length ${draw.length} >>`, draw);
        object(
            id + 2,
            `<< /Type /XObject /Subtype /Image /Width ${size.pixelWidth} /Height ${size.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${picture.length} >>`,
            picture,
        );
    });

    const count = pageId(pictures.length);
    const tableAt = length;

    write(`xref\n0 ${count}\n0000000000 65535 f \n`);

    for (let id = 1; id < count; id++) {
        write(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }

    write(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${tableAt}\n%%EOF\n`);

    return new Blob(parts, { type: 'application/pdf' });
}

/**
 * The PDF of a quotation's HTML, as the page looks on screen. With
 * `withEmailPictures`, also its first pages as pictures, which an email
 * shows in its body so the quotation is read without opening anything.
 *
 * @param {string} html
 * @param {{ title?: string, withEmailPictures?: boolean }} options
 * @return {Promise<{ blob: Blob, pages: number, missingPictures: number, emailPictures: Blob[] }>}
 */
export async function makeQuotationPdf(html, { title = 'Quotation', withEmailPictures = false } = {}) {
    const frame = await openFrame(html);

    try {
        const doc = frame.contentDocument;
        const missingPictures = await inlineResources(doc);

        await doc.fonts?.ready;
        await nextFrame();

        const height = Math.ceil(Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight));
        const starts = pageStarts(height, unbreakableBoxes(doc), forcedBreaks(doc));
        const background = pageBackground(doc);
        const rootFontSize = doc.defaultView.getComputedStyle(doc.documentElement).fontSize;

        doc.querySelectorAll(`[${EDITOR_ONLY}]`).forEach((node) => node.remove());

        // A picture of a page is drawn from strict XML, which has no place for control characters.
        const page = new XMLSerializer().serializeToString(doc.documentElement).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d', { willReadFrequently: true });
        const pictures = [];
        const emailPictures = [];

        canvas.width = PAGE_WIDTH * SCALE;
        canvas.height = PAGE_HEIGHT * SCALE;

        for (const [index, top] of starts.entries()) {
            const sliceHeight = Math.min(starts[index + 1] ?? height, top + PAGE_HEIGHT) - top;
            // The frame the page was measured in is one A4 page, so the picture is given the same window on it, moved down to this page.
            const svg =
                `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}" style="font-size:${rootFontSize}">` +
                `<foreignObject x="0" y="${-top}" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}" style="overflow:visible;font-size:medium">${page}</foreignObject></svg>`;
            const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);

            await image.decode().catch(() => {});

            context.fillStyle = background;
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.save();
            context.beginPath();
            context.rect(0, 0, canvas.width, Math.ceil(sliceHeight * SCALE));
            context.clip();
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            context.restore();

            // Space left under the last line (a margin, an empty paragraph) is not a page of its own.
            if (index > 0 && index === starts.length - 1 && isBlank(context, canvas.width, canvas.height)) {
                break;
            }

            const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));

            if (!blob) {
                throw new Error('The page could not be drawn.');
            }

            pictures.push(new Uint8Array(await blob.arrayBuffer()));

            if (withEmailPictures && emailPictures.length < MAX_EMAIL_PAGES) {
                const picture = await emailPicture(canvas, context);

                if (picture) {
                    emailPictures.push(picture);
                }
            }
        }

        return { blob: buildPdf(pictures, title), pages: pictures.length, missingPictures, emailPictures };
    } finally {
        frame.remove();
        cache.clear();
    }
}
