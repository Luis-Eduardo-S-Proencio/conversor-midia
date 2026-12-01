/** Das planilhas às partes de um arquivo .xlsx (Office Open XML). O ZIP é feito por quem chama. */
import { escapeXml, type DocxPart } from '../document/docx'
import type { Sheet, SheetCell } from '../document/sheets'

const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships'
const CONTENT = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
/** Limite de caracteres de uma célula do Excel. */
const MAX_TEXT = 32_767

/** 0 → "A", 26 → "AA". */
export function columnName(index: number): string {
  let name = ''
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + ((rest - 1) % 26)) + name
  return name
}

const FORBIDDEN_IN_NAME = new Set('[]:*?/\\')

/** Nome de planilha aceito: até 31 letras, sem os caracteres proibidos, sem repetir. */
function sheetNames(sheets: readonly Sheet[]): string[] {
  const taken = new Set<string>()
  return sheets.map((sheet, index) => {
    const base = Array.from(sheet.name, (char) => (FORBIDDEN_IN_NAME.has(char) ? ' ' : char)).join('').trim().slice(0, 31) || `Planilha ${index + 1}`
    let name = base
    for (let copy = 2; taken.has(name.toLowerCase()); copy += 1) name = `${base.slice(0, 27)} ${copy}`
    taken.add(name.toLowerCase())
    return name
  })
}

/** Estilos usados, cada combinação uma vez. */
class Styles {
  private readonly keys = new Map<string, number>()
  private readonly formats: string[] = []
  private readonly fills: string[] = []
  private readonly cells: string[] = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']

  of(cell: SheetCell): number {
    const { bold = false, shade, border = false, align, wrap = false, format } = cell
    if (!bold && !shade && !border && !align && !wrap && !format) return 0
    const key = JSON.stringify([bold, shade, border, align, wrap, format])
    const known = this.keys.get(key)
    if (known !== undefined) return known
    const numFmt = format === undefined ? 0 : 164 + this.indexOf(this.formats, format)
    const fill = shade === undefined ? 0 : 2 + this.indexOf(this.fills, shade)
    const alignment = align || wrap ? `<alignment${align ? ` horizontal="${align}"` : ''}${wrap ? ' wrapText="1"' : ''} vertical="top"/>` : ''
    this.cells.push(
      `<xf numFmtId="${numFmt}" fontId="${bold ? 1 : 0}" fillId="${fill}" borderId="${border ? 1 : 0}" xfId="0" applyNumberFormat="${format ? 1 : 0}" applyFont="${bold ? 1 : 0}" applyFill="${fill ? 1 : 0}" applyBorder="${border ? 1 : 0}" applyAlignment="${alignment ? 1 : 0}">${alignment}</xf>`,
    )
    const index = this.cells.length - 1
    this.keys.set(key, index)
    return index
  }

  private indexOf(list: string[], value: string): number {
    const at = list.indexOf(value)
    return at >= 0 ? at : list.push(value) - 1
  }

  xml(): string {
    const formats = this.formats.length > 0 ? `<numFmts count="${this.formats.length}">${this.formats.map((code, index) => `<numFmt numFmtId="${164 + index}" formatCode="${escapeXml(code)}"/>`).join('')}</numFmts>` : ''
    const fills = this.fills.map((color) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`).join('')
    const side = (name: string) => `<${name} style="thin"><color rgb="FF9A9A9A"/></${name}>`
    return `${DECLARATION}<styleSheet xmlns="${MAIN}">${formats}<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="${2 + this.fills.length}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${side('left')}${side('right')}${side('top')}${side('bottom')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${this.cells.length}">${this.cells.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  }
}

function cellXml(cell: SheetCell, reference: string, styles: Styles): string {
  const style = styles.of(cell)
  const attributes = `r="${reference}"${style > 0 ? ` s="${style}"` : ''}`
  if (cell.number !== undefined && Number.isFinite(cell.number)) return `<c ${attributes}><v>${cell.number}</v></c>`
  if (cell.text === '') return style > 0 ? `<c ${attributes}/>` : ''
  return `<c ${attributes} t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell.text.slice(0, MAX_TEXT))}</t></is></c>`
}

function sheetXml(sheet: Sheet, styles: Styles): string {
  const columns = sheet.widths.length > 0 ? `<cols>${sheet.widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width || 9}" customWidth="1"/>`).join('')}</cols>` : ''
  const rows = sheet.rows
    .map((row, index) => {
      const cells = Array.from(row, (cell, column) => (cell ? cellXml(cell, `${columnName(column)}${index + 1}`, styles) : '')).join('')
      return cells === '' ? '' : `<row r="${index + 1}">${cells}</row>`
    })
    .join('')
  const merges = sheet.merges.map((merge) => `<mergeCell ref="${columnName(merge.column)}${merge.row + 1}:${columnName(merge.column + merge.columnSpan - 1)}${merge.row + merge.rowSpan}"/>`)
  return `${DECLARATION}<worksheet xmlns="${MAIN}"><sheetFormatPr defaultRowHeight="15"/>${columns}<sheetData>${rows}</sheetData>${merges.length > 0 ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}</worksheet>`
}

export function xlsxParts(sheets: readonly Sheet[]): DocxPart[] {
  const styles = new Styles()
  const names = sheetNames(sheets)
  const bodies = sheets.map((sheet) => sheetXml(sheet, styles))
  const relations = sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${RELS}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')
  return [
    {
      path: '[Content_Types].xml',
      xml: `${DECLARATION}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CONTENT}.sheet.main+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="${CONTENT}.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${CONTENT}.styles+xml"/></Types>`,
    },
    { path: '_rels/.rels', xml: `${DECLARATION}<Relationships xmlns="${PACKAGE_RELS}"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    {
      path: 'xl/workbook.xml',
      xml: `${DECLARATION}<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><sheets>${names.map((name, index) => `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`,
    },
    { path: 'xl/_rels/workbook.xml.rels', xml: `${DECLARATION}<Relationships xmlns="${PACKAGE_RELS}">${relations}<Relationship Id="rId${sheets.length + 1}" Type="${RELS}/styles" Target="styles.xml"/></Relationships>` },
    ...bodies.map((xml, index) => ({ path: `xl/worksheets/sheet${index + 1}.xml`, xml })),
    { path: 'xl/styles.xml', xml: styles.xml() },
  ]
}
