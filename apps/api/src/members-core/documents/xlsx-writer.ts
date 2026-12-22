import { ZipArchive } from 'archiver';
import { buffer } from 'node:stream/consumers';

export type XlsxCell = string | number | null;

export interface XlsxTable {
  name: string;
  columns: readonly { header: string; width: number }[];
  rows: readonly (readonly XlsxCell[])[];
}

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const SPREADSHEET_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONSHIP_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_NS = 'http://schemas.openxmlformats.org/package/2006';
const CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const MAX_CELL_LENGTH = 32_767;
const HEADER_STYLE = ' s="1"';
const FORBIDDEN_IN_XML = /[^\t\n\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu;
const ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

const STYLES = `<styleSheet xmlns="${SPREADSHEET_NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export async function writeXlsx(tables: readonly XlsxTable[], creator: string): Promise<Buffer> {
  const zip = new ZipArchive({ zlib: { level: 6 } });
  const content = buffer(zip);
  for (const [name, xml] of Object.entries(workbookParts(tables, creator))) zip.append(XML_HEADER + xml, { name });
  const [body] = await Promise.all([content, zip.finalize()]);
  return body;
}

export function xmlText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(FORBIDDEN_IN_XML, '')
    .replace(/[&<>"]/g, (char) => ENTITIES[char]);
}

export function columnName(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26));
  return index < 26 ? letter : columnName(Math.floor(index / 26) - 1) + letter;
}

function workbookParts(tables: readonly XlsxTable[], creator: string): Record<string, string> {
  const sheets = tables.map((table, index) => ({ table, id: index + 1, file: `worksheets/sheet${index + 1}.xml` }));
  const overrides = [
    override('/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'),
    override('/xl/workbook.xml', `${CONTENT_TYPE}.sheet.main+xml`),
    override('/xl/styles.xml', `${CONTENT_TYPE}.styles+xml`),
    ...sheets.map(({ file }) => override(`/xl/${file}`, `${CONTENT_TYPE}.worksheet+xml`)),
  ];
  return {
    '[Content_Types].xml': `<Types xmlns="${PACKAGE_NS}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${overrides.join('')}</Types>`,
    '_rels/.rels': relationships([
      relationship(1, `${RELATIONSHIP_NS}/officeDocument`, 'xl/workbook.xml'),
      relationship(2, `${PACKAGE_NS}/relationships/metadata/core-properties`, 'docProps/core.xml'),
    ]),
    'docProps/core.xml': `<cp:coreProperties xmlns:cp="${PACKAGE_NS}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>${xmlText(creator)}</dc:creator></cp:coreProperties>`,
    'xl/workbook.xml': `<workbook xmlns="${SPREADSHEET_NS}" xmlns:r="${RELATIONSHIP_NS}"><sheets>${sheets.map(({ table, id }) => `<sheet name="${xmlText(table.name)}" sheetId="${id}" r:id="rId${id}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': relationships([
      ...sheets.map(({ id, file }) => relationship(id, `${RELATIONSHIP_NS}/worksheet`, file)),
      relationship(sheets.length + 1, `${RELATIONSHIP_NS}/styles`, 'styles.xml'),
    ]),
    'xl/styles.xml': STYLES,
    ...Object.fromEntries(sheets.map(({ table, file }) => [`xl/${file}`, worksheet(table)])),
  };
}

function override(part: string, type: string): string {
  return `<Override PartName="${part}" ContentType="${type}"/>`;
}

function relationships(items: readonly string[]): string {
  return `<Relationships xmlns="${PACKAGE_NS}/relationships">${items.join('')}</Relationships>`;
}

function relationship(id: number, type: string, target: string): string {
  return `<Relationship Id="rId${id}" Type="${type}" Target="${target}"/>`;
}

function worksheet({ columns, rows }: XlsxTable): string {
  const widths = columns.map((column, index) => `<col min="${index + 1}" max="${index + 1}" width="${column.width}" customWidth="1"/>`).join('');
  const header = `<row r="1"${HEADER_STYLE} customFormat="1">${cells(columns.map((column) => column.header), 1, HEADER_STYLE)}</row>`;
  const body = rows.map((row, index) => `<row r="${index + 2}">${cells(row, index + 2, '')}</row>`).join('');
  return `<worksheet xmlns="${SPREADSHEET_NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${widths && `<cols>${widths}</cols>`}<sheetData>${header}${body}</sheetData></worksheet>`;
}

function cells(values: readonly XlsxCell[], row: number, style: string): string {
  return values.map((value, index) => cell(value, `${columnName(index)}${row}`, style)).join('');
}

function cell(value: XlsxCell, reference: string, style: string): string {
  if (typeof value === 'string') return `<c r="${reference}"${style} t="inlineStr"><is><t xml:space="preserve">${xmlText(value.slice(0, MAX_CELL_LENGTH))}</t></is></c>`;
  return value === null || !Number.isFinite(value) ? '' : `<c r="${reference}"${style}><v>${value}</v></c>`;
}
