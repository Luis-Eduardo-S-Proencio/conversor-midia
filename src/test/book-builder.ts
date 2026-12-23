import { cellAddress } from '../core/office/xlsx/refs'
import { encodeXml } from '../core/office/xlsx/text'
import { Workbook, type Parts, type SheetRef } from '../core/office/xlsx/workbook'

/** Planilhas pequenas montadas à mão, para testar o motor de Excel sem um arquivo de verdade. */

/** Um valor, ou uma célula com fórmula e estilo. `null` não grava a célula. */
export type CellSpec = string | number | boolean | null | { value?: string | number; formula?: string; style?: number; error?: string }

export interface SheetSpec {
  name: string
  /** Da linha 1 para baixo; uma lista vazia pula a linha. */
  rows: CellSpec[][]
  /** O que vai depois de `<sheetData>` (mesclas, regras). */
  after?: string
  hidden?: boolean
}

const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

/** Os estilos: 0 geral, 1 data, 2 porcentagem, 3 texto. */
const STYLES = `${HEAD}<styleSheet ${MAIN}><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`

function cellText(spec: CellSpec, address: string): string {
  if (spec === null) return ''
  if (typeof spec === 'boolean') return `<c r="${address}" t="b"><v>${spec ? 1 : 0}</v></c>`
  if (typeof spec === 'number') return `<c r="${address}"><v>${spec}</v></c>`
  if (typeof spec === 'string') return `<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${encodeXml(spec)}</t></is></c>`
  const { value, formula, style, error } = spec
  const type = error === undefined ? (typeof value === 'string' ? ' t="str"' : '') : ' t="e"'
  const written = error ?? value
  return `<c r="${address}"${style === undefined ? '' : ` s="${style}"`}${type}>${formula === undefined ? '' : `<f>${encodeXml(formula)}</f>`}${written === undefined ? '' : `<v>${encodeXml(String(written))}</v>`}</c>`
}

export function bookParts(sheets: readonly SheetSpec[], { names = '', epoch1904 = false }: { names?: string; epoch1904?: boolean } = {}): Parts {
  const encoder = new TextEncoder()
  const parts: Parts = {}
  const write = (path: string, text: string) => {
    parts[path] = encoder.encode(text)
  }
  write('[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`)
  write('_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
  write('xl/workbook.xml', `${HEAD}<workbook ${MAIN} xmlns:r="${OFFICE}">${epoch1904 ? '<workbookPr date1904="1"/>' : ''}<sheets>${sheets.map(({ name, hidden }, index) => `<sheet name="${encodeXml(name)}" sheetId="${index + 1}"${hidden ? ' state="hidden"' : ''} r:id="rId${index + 1}"/>`).join('')}</sheets>${names && `<definedNames>${names}</definedNames>`}</workbook>`)
  write('xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`)
  write('xl/styles.xml', STYLES)
  sheets.forEach(({ rows, after = '' }, index) => {
    const data = rows.map((cells, at) => (cells.length === 0 ? '' : `<row r="${at + 1}">${cells.map((cell, column) => cellText(cell, cellAddress(at + 1, column + 1))).join('')}</row>`)).join('')
    write(`xl/worksheets/sheet${index + 1}.xml`, `${HEAD}<worksheet ${MAIN} xmlns:r="${OFFICE}"><sheetData>${data}</sheetData>${after}</worksheet>`)
  })
  return parts
}

export const book = (...sheets: SheetSpec[]): Workbook => new Workbook(bookParts(sheets))

export function sheetOf(workbook: Workbook, name?: string): SheetRef {
  const ref = name === undefined ? workbook.sheets[0] : workbook.sheets.find((sheet) => sheet.name === name)
  if (!ref) throw new Error(`Sem a aba ${name}`)
  return ref
}

/** Linha por linha, o que cada célula tem: a fórmula ("=A1*2"), ou o valor como aparece. Sem as células vazias do fim. */
export function grid(workbook: Workbook, name?: string): Record<number, string[]> {
  const sheet = workbook.sheet(sheetOf(workbook, name))
  return Object.fromEntries(
    sheet.rows.flatMap((row) => {
      const line: string[] = []
      for (const cell of sheet.cells(row)) {
        const text = cell.formula?.text ? `=${cell.formula.text}` : workbook.shown(cell)
        if (text !== '') line[cell.column - 1] = text
      }
      return line.length === 0 ? [] : [[row.number, Array.from(line, (text) => text ?? '')]]
    }),
  )
}
