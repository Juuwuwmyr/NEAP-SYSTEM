/**
 * Minimal dependency-free .xlsx (SpreadsheetML) writer.
 *
 * CSV cannot carry column widths, so Excel opens it with default narrow
 * columns and clipped text. This writer produces a real workbook with
 * fitted column widths, a styled header row and an optional frozen header.
 * The ZIP container uses the "stored" method (no compression), which every
 * spreadsheet app reads and keeps the implementation small.
 */

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const STYLE_IDS = {
    normal: 0,
    header: 1,
    title: 2,
    meta: 3,
    money: 4,
    hours: 5,
    section: 6,
    note: 7,
};

const MIN_COLUMN_WIDTH = 9;
const MAX_COLUMN_WIDTH = 56;

// ── ZIP container (stored entries) ──────────────────────────────────────────

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let index = 0; index < 256; index += 1) {
        let value = index;
        for (let bit = 0; bit < 8; bit += 1) {
            value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
        }
        table[index] = value >>> 0;
    }
    return table;
})();

function crc32(bytes) {
    let crc = 0xffffffff;
    for (let index = 0; index < bytes.length; index += 1) {
        crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
    const year = Math.max(date.getFullYear(), 1980);
    return {
        time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
        date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
    };
}

function buildZip(entries) {
    const encoder = new TextEncoder();
    const { time, date } = dosDateTime(new Date());
    const chunks = [];
    const central = [];
    let offset = 0;

    entries.forEach((entry) => {
        const nameBytes = encoder.encode(entry.name);
        const dataBytes = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data;
        const crc = crc32(dataBytes);

        const local = new Uint8Array(30 + nameBytes.length);
        const localView = new DataView(local.buffer);
        localView.setUint32(0, 0x04034b50, true); // local file header signature
        localView.setUint16(4, 20, true); // version needed to extract
        localView.setUint16(6, 0x0800, true); // UTF-8 file names
        localView.setUint16(8, 0, true); // compression method: stored
        localView.setUint16(10, time, true);
        localView.setUint16(12, date, true);
        localView.setUint32(14, crc, true);
        localView.setUint32(18, dataBytes.length, true); // compressed size
        localView.setUint32(22, dataBytes.length, true); // uncompressed size
        localView.setUint16(26, nameBytes.length, true);
        localView.setUint16(28, 0, true); // extra field length
        local.set(nameBytes, 30);
        chunks.push(local, dataBytes);

        const directory = new Uint8Array(46 + nameBytes.length);
        const dirView = new DataView(directory.buffer);
        dirView.setUint32(0, 0x02014b50, true); // central directory signature
        dirView.setUint16(4, 20, true); // version made by
        dirView.setUint16(6, 20, true); // version needed
        dirView.setUint16(8, 0x0800, true);
        dirView.setUint16(10, 0, true);
        dirView.setUint16(12, time, true);
        dirView.setUint16(14, date, true);
        dirView.setUint32(16, crc, true);
        dirView.setUint32(20, dataBytes.length, true);
        dirView.setUint32(24, dataBytes.length, true);
        dirView.setUint16(28, nameBytes.length, true);
        dirView.setUint16(30, 0, true); // extra
        dirView.setUint16(32, 0, true); // comment
        dirView.setUint16(34, 0, true); // disk number
        dirView.setUint16(36, 0, true); // internal attributes
        dirView.setUint32(38, 0, true); // external attributes
        dirView.setUint32(42, offset, true); // local header offset
        directory.set(nameBytes, 46);
        central.push(directory);

        offset += local.length + dataBytes.length;
    });

    const centralSize = central.reduce((sum, part) => sum + part.length, 0);
    const eocd = new Uint8Array(22);
    const eocdView = new DataView(eocd.buffer);
    eocdView.setUint32(0, 0x06054b50, true); // end of central directory
    eocdView.setUint16(4, 0, true);
    eocdView.setUint16(6, 0, true);
    eocdView.setUint16(8, entries.length, true);
    eocdView.setUint16(10, entries.length, true);
    eocdView.setUint32(12, centralSize, true);
    eocdView.setUint32(16, offset, true);
    eocdView.setUint16(20, 0, true);

    const all = [...chunks, ...central, eocd];
    const totalSize = all.reduce((sum, part) => sum + part.length, 0);
    const output = new Uint8Array(totalSize);
    let cursor = 0;
    all.forEach((part) => {
        output.set(part, cursor);
        cursor += part.length;
    });
    return output;
}

// ── Spreadsheet XML ─────────────────────────────────────────────────────────

function escapeXml(value) {
    return String(value)
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function columnLetter(index) {
    let current = index + 1;
    let letters = '';
    while (current > 0) {
        const remainder = (current - 1) % 26;
        letters = String.fromCharCode(65 + remainder) + letters;
        current = Math.floor((current - 1) / 26);
    }
    return letters;
}

function sanitizeSheetName(name) {
    const cleaned = String(name ?? '')
        .replace(/[\\/?*[\]:]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 31);
    return cleaned || 'Sheet1';
}

function resolveStyle(style) {
    if (typeof style === 'number' && Number.isInteger(style) && style >= 0 && style < Object.keys(STYLE_IDS).length) {
        return style;
    }
    if (typeof style === 'string' && style in STYLE_IDS) return STYLE_IDS[style];
    return STYLE_IDS.normal;
}

function normalizeCell(cell) {
    if (cell && typeof cell === 'object' && !Array.isArray(cell)) {
        return { value: cell.value ?? cell.v ?? '', style: cell.style ?? null };
    }
    return { value: cell, style: null };
}

function normalizeRow(row) {
    if (Array.isArray(row)) {
        return { cells: row.map(normalizeCell), style: null, ignoreWidth: false, height: null };
    }
    if (row && typeof row === 'object') {
        const cells = Array.isArray(row.cells) ? row.cells : [];
        return {
            cells: cells.map(normalizeCell),
            style: row.style ?? null,
            ignoreWidth: Boolean(row.ignoreWidth),
            height: row.height ?? null,
        };
    }
    return { cells: [normalizeCell(row)], style: null, ignoreWidth: false, height: null };
}

function displayText(value, styleId) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') {
        if (!Number.isFinite(value)) return '';
        if (styleId === STYLE_IDS.money) {
            return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }
        if (styleId === STYLE_IDS.hours) return value.toFixed(1);
        return String(value);
    }
    if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
    return String(value);
}

function computeColumnWidths(rows, columnCount, explicitWidths) {
    const longest = new Array(columnCount).fill(0);

    rows.forEach((row) => {
        if (row.ignoreWidth) return;
        row.cells.forEach((cell, index) => {
            const styleId = resolveStyle(cell.style ?? row.style);
            const bold = styleId === STYLE_IDS.header || styleId === STYLE_IDS.title || styleId === STYLE_IDS.section;
            const lines = displayText(cell.value, styleId).split(/\r?\n/);
            let widest = 0;
            lines.forEach((line) => {
                if (line.length > widest) widest = line.length;
            });
            if (widest > 0) widest += bold ? 1 : 0;
            if (widest > longest[index]) longest[index] = widest;
        });
    });

    const widths = [];
    for (let index = 0; index < columnCount; index += 1) {
        const override = explicitWidths ? explicitWidths[index] : undefined;
        if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
            widths.push(Math.min(255, override));
        } else {
            const fitted = longest[index] + 2;
            widths.push(Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, fitted)));
        }
    }
    return widths;
}

function formatWidth(width) {
    return String(Math.round(width * 100) / 100);
}

function buildStylesXml() {
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<numFmts count="2">' +
        '<numFmt numFmtId="164" formatCode="#,##0.00"/>' +
        '<numFmt numFmtId="165" formatCode="0.0"/>' +
        '</numFmts>' +
        '<fonts count="4">' +
        '<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
        '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
        '<font><b/><sz val="13"/><color rgb="FF10294F"/><name val="Calibri"/><family val="2"/></font>' +
        '<font><i/><sz val="10"/><color rgb="FF52637A"/><name val="Calibri"/><family val="2"/></font>' +
        '</fonts>' +
        '<fills count="3">' +
        '<fill><patternFill patternType="none"/></fill>' +
        '<fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFEAF0F7"/><bgColor indexed="64"/></patternFill></fill>' +
        '</fills>' +
        '<borders count="2">' +
        '<border><left/><right/><top/><bottom/><diagonal/></border>' +
        '<border><left/><right/><top/><bottom style="thin"><color rgb="FFB9C8D9"/></bottom><diagonal/></border>' +
        '</borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="8">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
        '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
        '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
        '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
        '</cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        '</styleSheet>'
    );
}

function buildSheetXml(rows, widths, freezeRows) {
    const parts = [];
    parts.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
    parts.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">');
    const lastColumn = columnLetter(Math.max(widths.length - 1, 0));
    const lastRow = Math.max(rows.length, 1);
    parts.push(`<dimension ref="A1:${lastColumn}${lastRow}"/>`);

    if (freezeRows > 0) {
        const topCell = `A${freezeRows + 1}`;
        parts.push(
            '<sheetViews><sheetView workbookViewId="0">' +
                `<pane ySplit="${freezeRows}" topLeftCell="${topCell}" activePane="bottomLeft" state="frozen"/>` +
                `<selection pane="bottomLeft" activeCell="${topCell}" sqref="${topCell}"/>` +
                '</sheetView></sheetViews>'
        );
    } else {
        parts.push('<sheetViews><sheetView workbookViewId="0"/></sheetViews>');
    }
    parts.push('<sheetFormatPr defaultRowHeight="15"/>');

    if (widths.length > 0) {
        parts.push('<cols>');
        widths.forEach((width, index) => {
            parts.push(`<col min="${index + 1}" max="${index + 1}" width="${formatWidth(width)}" customWidth="1"/>`);
        });
        parts.push('</cols>');
    }

    parts.push('<sheetData>');
    rows.forEach((row, rowIndex) => {
        const rowNumber = rowIndex + 1;
        const rowAttrs = [`r="${rowNumber}"`];
        if (row.height) {
            rowAttrs.push(`ht="${row.height}"`, 'customHeight="1"');
        }
        let cellsXml = '';
        row.cells.forEach((cell, cellIndex) => {
            const { value, style } = cell;
            if (value === null || value === undefined || value === '') return;
            const styleId = resolveStyle(style ?? row.style);
            const ref = `${columnLetter(cellIndex)}${rowNumber}`;
            const styleAttr = styleId ? ` s="${styleId}"` : '';
            if (typeof value === 'number' && Number.isFinite(value)) {
                cellsXml += `<c r="${ref}"${styleAttr}><v>${value}</v></c>`;
            } else if (typeof value === 'boolean') {
                cellsXml += `<c r="${ref}"${styleAttr} t="b"><v>${value ? 1 : 0}</v></c>`;
            } else {
                cellsXml += `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
            }
        });
        parts.push(cellsXml ? `<row ${rowAttrs.join(' ')}>${cellsXml}</row>` : `<row ${rowAttrs.join(' ')}/>`);
    });
    parts.push('</sheetData>');
    parts.push('<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>');
    parts.push('</worksheet>');
    return parts.join('');
}

function buildWorkbookXml(sheetName) {
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
        '</workbook>'
    );
}

const CONTENT_TYPES_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '</Types>';

const ROOT_RELS_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

const WORKBOOK_RELS_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

/**
 * Build the raw .xlsx bytes.
 *
 * @param {object} options
 * @param {string} [options.sheetName='Sheet1']
 * @param {Array} [options.rows=[]] Row is an array of cells, or
 *   `{ cells, style, ignoreWidth, height }`. A cell is a string/number or
 *   `{ value, style }` where style is 'header' | 'title' | 'meta' | 'money'
 *   | 'hours' | 'section' | 'note'.
 * @param {number[]|Record<number, number>} [options.widths] Explicit column
 *   widths (character units); omitted columns are fitted to their content.
 * @param {number} [options.freezeRows=1] Number of top rows kept frozen.
 */
export function buildXlsxBytes({ sheetName = 'Sheet1', rows = [], widths = null, freezeRows = 1 } = {}) {
    const normalizedRows = (rows ?? []).map(normalizeRow);
    const explicitWidths = Array.isArray(widths) ? widths : widths ?? null;
    const contentColumns = normalizedRows.reduce((max, row) => Math.max(max, row.cells.length), 0);
    const overrideColumns = Array.isArray(explicitWidths)
        ? explicitWidths.length
        : explicitWidths && typeof explicitWidths === 'object'
            ? Object.keys(explicitWidths).reduce((max, key) => Math.max(max, Number(key) + 1), 0)
            : 0;
    const columnCount = Math.max(contentColumns, overrideColumns, 1);
    const frozen = Number.isInteger(freezeRows) && freezeRows > 0 ? Math.min(freezeRows, normalizedRows.length) : 0;
    const computedWidths = computeColumnWidths(normalizedRows, columnCount, explicitWidths);
    const safeSheetName = sanitizeSheetName(sheetName);

    return buildZip([
        { name: '[Content_Types].xml', data: CONTENT_TYPES_XML },
        { name: '_rels/.rels', data: ROOT_RELS_XML },
        { name: 'xl/workbook.xml', data: buildWorkbookXml(safeSheetName) },
        { name: 'xl/_rels/workbook.xml.rels', data: WORKBOOK_RELS_XML },
        { name: 'xl/styles.xml', data: buildStylesXml() },
        { name: 'xl/worksheets/sheet1.xml', data: buildSheetXml(normalizedRows, computedWidths, frozen) },
    ]);
}

/** Same as buildXlsxBytes but wrapped in a Blob ready for download. */
export function buildXlsxBlob(options) {
    return new Blob([buildXlsxBytes(options)], { type: XLSX_MIME });
}

/** Trigger a browser download of the workbook. */
export function downloadXlsx(filename, options) {
    const rawName = String(filename ?? 'export').trim() || 'export';
    const baseName = rawName.replace(/\.(csv|xlsx)$/i, '');
    const blob = buildXlsxBlob(options);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName}.xlsx`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
