/**
 * Makes an Excel workbook in the browser, without a library: an .xlsx file
 * is a zip of a few XML files. Amounts and dates are real numbers and dates,
 * so Excel can add up, sort and filter them.
 */

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const SHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

/** The cell looks in styles.xml below, by their place in its cellXfs. */
const STYLES = { text: 0, title: 1, header: 2, date: 3, amount: 4, count: 5, totalText: 6, totalAmount: 7, totalCount: 8, note: 9 };

const escapeXml = (text) =>
    String(text)
        // Characters XML has no place for, which would stop Excel opening the file.
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

/** 0 → A, 25 → Z, 26 → AA. */
function columnName(index) {
    let name = '';

    for (let left = index + 1; left > 0; left = Math.floor((left - 1) / 26)) {
        name = String.fromCharCode(65 + ((left - 1) % 26)) + name;
    }

    return name;
}

/** A day (YYYY-MM-DD) as Excel counts them, from the end of 1899. */
const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / 86_400_000 + 25_569;

function cell(column, row, value, style) {
    const at = `r="${columnName(column)}${row}" s="${style}"`;

    if (value === null || value === undefined || value === '') {
        return `<c ${at}/>`;
    }

    return typeof value === 'number' ? `<c ${at}><v>${value}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

const styles = `${XML}<styleSheet xmlns="${MAIN}">
<numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\ mmm\\ yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="15"/><color rgb="FF0B1A5C"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1D3FBB"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF0FE"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="165" fontId="3" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
<xf numFmtId="3" fontId="3" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
</styleSheet>`;

/**
 * One sheet: a title, lines saying what it covers, then the table with its
 * header kept in view, a filter on every column and a row of totals.
 */
function sheetXml({ title, notes = [], columns, rows, totals, isRtl }) {
    const lines = [];
    let row = 0;
    const add = (cells) => lines.push(`<row r="${++row}">${cells(row)}</row>`);

    add((at) => cell(0, at, title, STYLES.title));
    notes.forEach((note) => add((at) => cell(0, at, note, STYLES.note)));
    row++;
    add((at) => columns.map((column, index) => cell(index, at, column.header, STYLES.header)).join(''));

    const headerRow = row;

    rows.forEach((values) =>
        add((at) => values.map((value, index) => cell(index, at, columns[index].type === 'date' && value ? dayNumber(value) : value, STYLES[columns[index].type ?? 'text'])).join('')),
    );

    const lastRow = row;

    if (totals) {
        add((at) => totals.map((value, index) => cell(index, at, value, { amount: STYLES.totalAmount, count: STYLES.totalCount }[columns[index].type] ?? STYLES.totalText)).join(''));
    }

    const widths = columns.map((column, index) => `<col min="${index + 1}" max="${index + 1}" width="${column.width ?? 16}" customWidth="1"/>`).join('');

    return (
        `${XML}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
        `<sheetViews><sheetView workbookViewId="0"${isRtl ? ' rightToLeft="1"' : ''}><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
        `<cols>${widths}</cols><sheetData>${lines.join('')}</sheetData>` +
        `<autoFilter ref="A${headerRow}:${columnName(columns.length - 1)}${lastRow}"/>` +
        `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`
    );
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
    let value = index;

    for (let bit = 0; bit < 8; bit++) {
        value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
    }

    return value;
});

function crc32(bytes) {
    let crc = 0xffffffff;

    for (const byte of bytes) {
        crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }

    return (crc ^ 0xffffffff) >>> 0;
}

/**
 * The files as a zip, stored as they are.
 *
 * @param {Array<[string, string]>} files each name and its text
 */
function zip(files) {
    const encoder = new TextEncoder();
    const parts = [];
    const directory = [];
    let offset = 0;

    // The numbers of a zip header: [value, bytes].
    const header = (fields) => {
        const view = new DataView(new ArrayBuffer(fields.reduce((length, [, size]) => length + size, 0)));
        let at = 0;

        fields.forEach(([value, size]) => {
            size === 4 ? view.setUint32(at, value, true) : view.setUint16(at, value, true);
            at += size;
        });

        return new Uint8Array(view.buffer);
    };

    files.forEach(([name, text]) => {
        const nameBytes = encoder.encode(name);
        const bytes = encoder.encode(text);
        // Version, flags, method (stored), time and day (1 January 1980), checksum, sizes, name length, extra length.
        const common = [
            [20, 2],
            [0, 2],
            [0, 2],
            [0, 2],
            [33, 2],
            [crc32(bytes), 4],
            [bytes.length, 4],
            [bytes.length, 4],
            [nameBytes.length, 2],
            [0, 2],
        ];
        const local = header([[0x04034b50, 4], ...common]);

        // After the shared part: comment length, disk, attributes (2 and 4 bytes) and where the file starts.
        directory.push(header([[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]), nameBytes);
        parts.push(local, nameBytes, bytes);
        offset += local.length + nameBytes.length + bytes.length;
    });

    const directorySize = directory.reduce((length, part) => length + part.length, 0);
    const end = header([
        [0x06054b50, 4],
        [0, 2],
        [0, 2],
        [files.length, 2],
        [files.length, 2],
        [directorySize, 4],
        [offset, 4],
        [0, 2],
    ]);

    return [...parts, ...directory, end];
}

/** A name Excel takes for a sheet: 31 characters, without the ones it forbids. */
const sheetName = (name) => escapeXml(name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31));

/**
 * A workbook of sheets. A column's `type` is `text` (the default), `date`
 * (values as YYYY-MM-DD), `amount` or `count`; `totals` is a last row with a
 * value or null for each column.
 *
 * @param {Array<{ name: string, title: string, notes?: string[], columns: Array<{ header: string, type?: string, width?: number }>, rows: Array<Array<string|number|null>>, totals?: Array<string|number|null>, isRtl?: boolean }>} sheets
 * @return {Blob}
 */
export function makeWorkbook(sheets) {
    const files = [
        [
            '[Content_Types].xml',
            `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
                `<Override PartName="/xl/workbook.xml" ContentType="${SHEET_TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${SHEET_TYPE}.styles+xml"/>` +
                `${sheets.map((sheet, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="${SHEET_TYPE}.worksheet+xml"/>`).join('')}</Types>`,
        ],
        ['_rels/.rels', `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
        [
            'xl/workbook.xml',
            `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><sheets>${sheets.map((sheet, index) => `<sheet name="${sheetName(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`,
        ],
        [
            'xl/_rels/workbook.xml.rels',
            `${XML}<Relationships xmlns="${PACKAGE}/relationships">${sheets.map((sheet, index) => `<Relationship Id="rId${index + 1}" Type="${RELATIONS}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')}` +
                `<Relationship Id="rId${sheets.length + 1}" Type="${RELATIONS}/styles" Target="styles.xml"/></Relationships>`,
        ],
        ['xl/styles.xml', styles],
        ...sheets.map((sheet, index) => [`xl/worksheets/sheet${index + 1}.xml`, sheetXml(sheet)]),
    ];

    return new Blob(zip(files), { type: `${SHEET_TYPE}.sheet` });
}
