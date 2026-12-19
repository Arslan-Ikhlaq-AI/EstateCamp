/** A grey box saying where the logo goes, until a picture replaces it. */
const logoPlaceholder = (label) =>
    `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" rx="14" fill="#eef2f9"/><rect x="1" y="1" width="238" height="118" rx="13" fill="none" stroke="#b9c4d9" stroke-dasharray="7 6"/><text x="120" y="68" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="#6b7a99">${label}</text></svg>`,
    )}`;

const escape = (text) => text.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);

/**
 * A ready-made quotation for a company that has no template of its own
 * yet: letterhead, who it is for, a table of items with a total, terms and
 * signatures, on one A4 page, with blanks for what changes each time. The
 * words come from the translations (`quotations.starter`), so it starts in
 * the language the company works in; everything in it can be changed.
 *
 * @param {(key: string) => string} t
 * @param {'ltr'|'rtl'} dir
 * @param {{ name: string, currency: string }} company
 * @return {string}
 */
export function starterTemplate(t, dir, company) {
    const word = (key) => escape(t(`quotations.starter.${key}`));
    const start = dir === 'rtl' ? 'right' : 'left';
    const end = dir === 'rtl' ? 'left' : 'right';
    const currency = escape(company.currency || '');
    const row = (number) => `
            <tr>
                <td class="center">${number}</td>
                <td>${word('itemName')}<div class="note">${word('itemNote')}</div></td>
                <td class="center">1</td>
                <td class="money">0.00</td>
                <td class="money">0.00</td>
            </tr>`;

    return `<!DOCTYPE html>
<html lang="${dir === 'rtl' ? 'ar' : 'en'}" dir="${dir}">
<head>
<meta charset="utf-8">
<title>${word('title')}</title>
<style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, 'Segoe UI', Tahoma, sans-serif; font-size: 14px; line-height: 1.55; color: #1f2937; background: #ffffff; }
    .page { padding: 56px 56px 48px; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; padding-bottom: 24px; border-bottom: 3px solid #1e40af; }
    .logo { width: 120px; height: auto; display: block; margin-bottom: 12px; }
    .company { font-size: 22px; font-weight: 700; color: #0b1a5c; line-height: 1.25; }
    .muted { color: #6b7280; font-size: 13px; }
    .doc { text-align: ${end}; }
    .doc h1 { margin: 0 0 10px; font-size: 30px; letter-spacing: 2px; color: #1e40af; line-height: 1.1; }
    .doc table { margin-${start}: auto; border-collapse: collapse; }
    .doc td { padding: 2px 0 2px 0; font-size: 13px; }
    .doc td:first-child { color: #6b7280; padding-${end}: 14px; text-align: ${start}; }
    .doc td:last-child { font-weight: 700; }
    .for { display: flex; gap: 24px; margin-top: 28px; }
    .for > div { flex: 1; background: #f4f7fd; border-radius: 10px; padding: 16px 18px; }
    .label { font-size: 11px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: #1e40af; margin-bottom: 6px; }
    .name { font-size: 16px; font-weight: 700; color: #0b1a5c; }
    .intro { margin: 26px 0 18px; }
    table.items { width: 100%; border-collapse: collapse; }
    table.items th { background: #1e40af; color: #ffffff; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; padding: 10px 12px; text-align: ${start}; }
    table.items td { padding: 11px 12px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
    table.items .center { text-align: center; width: 56px; }
    table.items .money { text-align: ${end}; width: 110px; white-space: nowrap; }
    table.items .note { color: #6b7280; font-size: 12px; }
    .totals { display: flex; justify-content: flex-end; margin-top: 14px; }
    .totals table { border-collapse: collapse; min-width: 280px; }
    .totals td { padding: 7px 12px; }
    .totals td:last-child { text-align: ${end}; white-space: nowrap; }
    .totals .grand td { background: #0b1a5c; color: #ffffff; font-weight: 700; font-size: 16px; }
    .terms { margin-top: 28px; }
    .terms ul { margin: 6px 0 0; padding-${start}: 20px; }
    .signs { display: flex; gap: 40px; margin-top: 54px; }
    .signs > div { flex: 1; border-top: 1px solid #9ca3af; padding-top: 8px; font-size: 13px; }
    .foot { margin-top: 36px; text-align: center; color: #6b7280; font-size: 12px; }
</style>
</head>
<body>
<div class="page">
    <div class="head">
        <div>
            <img class="logo" src="${logoPlaceholder(word('logo'))}" alt="">
            <div class="company">${escape(company.name || t('quotations.starter.company'))}</div>
            <div class="muted">${word('address')}</div>
            <div class="muted">${word('contact')}</div>
        </div>
        <div class="doc">
            <h1>${word('title')}</h1>
            <table>
                <tr><td>${word('number')}</td><td>{{quotation_number}}</td></tr>
                <tr><td>${word('date')}</td><td>{{date}}</td></tr>
                <tr><td>${word('validFor')}</td><td>${word('validDays')}</td></tr>
            </table>
        </div>
    </div>

    <div class="for">
        <div>
            <div class="label">${word('preparedFor')}</div>
            <div class="name">{{client_name}}</div>
            <div><bdi dir="ltr">{{client_phone}}</bdi></div>
            <div>{{client_email}}</div>
        </div>
        <div>
            <div class="label">${word('about')}</div>
            <div class="name">{{subject}}</div>
            <div class="muted">${word('aboutHint')}</div>
        </div>
    </div>

    <p class="intro">${word('intro')}</p>

    <table class="items">
        <thead>
            <tr>
                <th class="center">#</th>
                <th>${word('description')}</th>
                <th class="center">${word('quantity')}</th>
                <th class="money">${word('rate')} (${currency})</th>
                <th class="money">${word('amount')} (${currency})</th>
            </tr>
        </thead>
        <tbody>${row(1)}${row(2)}${row(3)}
        </tbody>
    </table>

    <div class="totals">
        <table>
            <tr><td>${word('subtotal')}</td><td>${currency} 0.00</td></tr>
            <tr><td>${word('vat')}</td><td>${currency} 0.00</td></tr>
            <tr class="grand"><td>${word('total')}</td><td>${currency} {{total}}</td></tr>
        </table>
    </div>

    <div class="terms">
        <div class="label">${word('terms')}</div>
        <ul>
            <li>${word('term1')}</li>
            <li>${word('term2')}</li>
            <li>${word('term3')}</li>
        </ul>
    </div>

    <div class="signs">
        <div>${word('preparedBy')}: <strong>{{prepared_by}}</strong></div>
        <div>${word('acceptedBy')}:</div>
    </div>

    <div class="foot">${word('thanks')}</div>
</div>
</body>
</html>`;
}
