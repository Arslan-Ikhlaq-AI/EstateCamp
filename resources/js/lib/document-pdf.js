import { makeQuotationPdf } from './quotation-pdf';

/**
 * Downloads a document shown on the page, such as an invoice, as a PDF made
 * in the browser: the element is copied with the app's own stylesheets into
 * an A4-wide page, always in the light theme, and drawn as the quotations
 * are, so Arabic and every other script come out as on screen.
 *
 * @param {HTMLElement} element
 * @param {{ title: string, fileName: string }} options
 */
export async function downloadDocumentPdf(element, { title, fileName }) {
    const styles = [...document.querySelectorAll('link[rel~="stylesheet" i][href], style')]
        .map((node) => {
            const copy = node.cloneNode(true);

            if (copy.tagName === 'LINK') {
                copy.setAttribute('href', node.href);
            }

            return copy.outerHTML;
        })
        .join('');
    const root = document.documentElement;
    const html =
        `<!DOCTYPE html><html lang="${root.lang || 'en'}" dir="${root.dir || 'ltr'}"><head><meta charset="utf-8">${styles}</head>` +
        `<body style="margin:0;background:#ffffff"><div style="padding:24px">${element.outerHTML}</div></body></html>`;

    const { blob } = await makeQuotationPdf(html, { title });
    const link = document.createElement('a');

    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
