import { buildPdf, loadImage } from './quotation-pdf';

/**
 * Makes the PDF of a report's table in the browser: landscape A4 pages with
 * the company's letterhead, what the report covers, its totals and the whole
 * table, its header repeated and every page numbered. The browser draws each
 * page as a picture, as for quotations, so Arabic and every other script come
 * out right; the text of such a PDF cannot be selected.
 */

const PAGE_WIDTH = 1123;
const PAGE_HEIGHT = 794;
const SCALE = 2;
const SIZE = { width: 841.89, height: 595.28, pixelWidth: PAGE_WIDTH * SCALE, pixelHeight: PAGE_HEIGHT * SCALE };
const JPEG_QUALITY = 0.9;

const MARGIN = 40;
const ROW_HEIGHT = 26;
const HEADER_HEIGHT = 30;
const LETTERHEAD_HEIGHT = 96;
const NOTE_HEIGHT = 18;
const FIGURES_HEIGHT = 74;
const FOOTER_HEIGHT = 28;

/** The most lines one PDF holds; past it the browser would take too long and too much memory. */
export const MAX_PDF_ROWS = 2500;

const escapeXml = (text) =>
    String(text ?? '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

/** A picture written into the page, which can load nothing from outside itself; null when it cannot be fetched. */
async function pictureData(url) {
    if (!url) {
        return null;
    }

    try {
        const response = await fetch(url);

        if (!response.ok) {
            return null;
        }

        const blob = await response.blob();

        return await new Promise((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    } catch {
        return null;
    }
}

const ONE_LINE = 'overflow:hidden;white-space:nowrap;text-overflow:ellipsis';

function tableRow(columns, values, { height, style, cellStyle = '' }) {
    const cells = columns
        .map(
            (column, index) =>
                `<div dir="${column.align === 'end' ? 'ltr' : 'auto'}" style="width:${column.width}%;box-sizing:border-box;padding:0 8px;text-align:${column.align === 'end' ? 'var(--end)' : 'var(--start)'};${ONE_LINE};${cellStyle}">${escapeXml(values[index] ?? '')}</div>`,
        )
        .join('');

    return `<div style="display:flex;align-items:center;height:${height}px;${style}">${cells}</div>`;
}

/**
 * @param {{
 *   title: string, company: { name: string, legalName: ?string, logoUrl: ?string, address: string[], phone: ?string, email: ?string },
 *   covers: string, preparedLine: string, notes: string[], figures: Array<{ label: string, value: string }>,
 *   columns: Array<{ header: string, width: number, align?: string }>, rows: string[][], totals: string[],
 *   pageLabel: (page: number, pages: number) => string, isRtl: boolean, headings?: string[][],
 * }} report each column's `width` is its share of the page in percent, and
 * `headings` are those of the `rows` that head the ones below them
 * @return {Promise<Blob>}
 */
export async function makeReportPdf({ title, company, covers, preparedLine, notes, figures, columns, rows, totals, pageLabel, isRtl, headings = [] }) {
    const logo = await pictureData(company.logoUrl);
    const roomForRows = (top) => Math.floor((PAGE_HEIGHT - MARGIN * 2 - FOOTER_HEIGHT - top - HEADER_HEIGHT) / ROW_HEIGHT);
    const firstPage = roomForRows(LETTERHEAD_HEIGHT + notes.length * NOTE_HEIGHT + FIGURES_HEIGHT);
    const nextPages = roomForRows(0);
    // The totals are the table's last line, wherever that falls.
    const lines = [];

    for (const line of [...rows, totals]) {
        const isLastOnPage = lines.length === firstPage - 1 || (lines.length >= firstPage && (lines.length - firstPage) % nextPages === nextPages - 1);

        // A heading at the foot of a page goes over to the next, with what it heads.
        lines.push(...(isLastOnPage && headings.includes(line) ? [[], line] : [line]));
    }

    const slices = [lines.slice(0, firstPage)];

    for (let at = firstPage; at < lines.length; at += nextPages) {
        slices.push(lines.slice(at, at + nextPages));
    }

    const letterhead =
        `<div style="display:flex;justify-content:space-between;gap:24px;height:${LETTERHEAD_HEIGHT - 14}px;margin-bottom:14px;box-sizing:border-box;border-bottom:2px solid #1d3fbb">` +
        `<div style="display:flex;gap:14px;min-width:0">${logo ? `<img src="${logo}" style="height:58px;max-width:150px;object-fit:contain" />` : ''}` +
        `<div style="min-width:0;text-align:var(--start);font-size:12px;line-height:17px;color:#475569"><div dir="auto" style="font-size:17px;line-height:23px;font-weight:700;color:#0b1a5c;${ONE_LINE}">${escapeXml(company.legalName ?? company.name)}</div>` +
        `<div dir="auto" style="${ONE_LINE}">${escapeXml(company.address.join(', '))}</div><div dir="auto" style="${ONE_LINE}">${escapeXml([company.phone, company.email].filter(Boolean).join(' · '))}</div></div></div>` +
        `<div style="text-align:var(--end);flex-shrink:0;font-size:12px;line-height:17px;color:#475569"><div style="font-size:20px;line-height:25px;font-weight:800;color:#0b1a5c">${escapeXml(title)}</div>` +
        `<div style="font-size:13px;font-weight:600;color:#0f172a">${escapeXml(covers)}</div><div>${escapeXml(preparedLine)}</div></div></div>`;
    const noteLines = notes.map((note) => `<div style="height:${NOTE_HEIGHT}px;font-size:12px;line-height:${NOTE_HEIGHT}px;color:#475569;${ONE_LINE}">${escapeXml(note)}</div>`).join('');
    const figureBoxes =
        `<div style="display:flex;gap:12px;height:${FIGURES_HEIGHT}px;box-sizing:border-box;padding:6px 0 14px">` +
        figures
            .map(
                (figure) =>
                    `<div style="flex:1;box-sizing:border-box;padding:7px 14px;border-radius:8px;background:#eef3fe"><div style="font-size:11px;line-height:16px;color:#475569">${escapeXml(figure.label)}</div><div style="font-size:17px;line-height:23px;font-weight:700;color:#0b1a5c"><bdi>${escapeXml(figure.value)}</bdi></div></div>`,
            )
            .join('') +
        '</div>';
    const tableHeader = tableRow(
        columns,
        columns.map((column) => column.header),
        { height: HEADER_HEIGHT, style: 'background:#1d3fbb;color:#ffffff;font-size:12px;font-weight:700' },
    );

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const pictures = [];
    let lineNumber = 0;

    canvas.width = SIZE.pixelWidth;
    canvas.height = SIZE.pixelHeight;

    for (const [index, slice] of slices.entries()) {
        const body = slice
            .map((values) => {
                lineNumber++;

                if (headings.includes(values)) {
                    return tableRow(columns, values, { height: ROW_HEIGHT, style: 'background:#eef3fe;color:#0b1a5c;font-size:12px', cellStyle: 'font-weight:700' });
                }

                return values === totals
                    ? tableRow(columns, values, { height: ROW_HEIGHT, style: 'background:#dfe8fd;color:#0b1a5c;font-size:12px', cellStyle: 'font-weight:700' })
                    : tableRow(columns, values, { height: ROW_HEIGHT, style: `background:${lineNumber % 2 === 0 ? '#f6f8fc' : '#ffffff'};color:#0f172a;font-size:12px` });
            })
            .join('');
        const svg =
            `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}"><foreignObject width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}">` +
            `<div xmlns="http://www.w3.org/1999/xhtml" dir="${isRtl ? 'rtl' : 'ltr'}" style="--start:${isRtl ? 'right' : 'left'};--end:${isRtl ? 'left' : 'right'};position:relative;box-sizing:border-box;width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px;padding:${MARGIN}px;background:#ffffff;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,'Noto Sans','Noto Sans Arabic',Tahoma,sans-serif;font-variant-numeric:tabular-nums">` +
            `${index === 0 ? letterhead + noteLines + figureBoxes : ''}${tableHeader}${body}` +
            `<div style="position:absolute;left:${MARGIN}px;right:${MARGIN}px;bottom:${MARGIN - 12}px;display:flex;justify-content:space-between;font-size:11px;color:#64748b"><span>${escapeXml(`${title} · ${covers}`)}</span><span>${escapeXml(pageLabel(index + 1, slices.length))}</span></div>` +
            '</div></foreignObject></svg>';
        const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);

        await image.decode().catch(() => {});
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);

        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));

        if (!blob) {
            throw new Error('The page could not be drawn.');
        }

        pictures.push(new Uint8Array(await blob.arrayBuffer()));
    }

    return buildPdf(pictures, `${title} · ${covers}`, SIZE);
}
