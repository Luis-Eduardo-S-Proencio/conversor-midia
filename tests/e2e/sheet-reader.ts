/** Planilhas nos testes de ponta a ponta: montar uma pequena e ler o resultado, sem usar o código do site. */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { Payload } from './kit-tool.ts'

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

type Value = string | number | null

const letter = (index: number) => String.fromCharCode(65 + index)

/** Uma aba com textos e números. */
export function tinyBook(name: string, rows: readonly Value[][]): Payload {
  const data = rows
    .map((row, at) => `<row r="${at + 1}">${row.map((value, column) => (value === null ? '' : typeof value === 'number' ? `<c r="${letter(column)}${at + 1}"><v>${value}</v></c>` : `<c r="${letter(column)}${at + 1}" t="inlineStr"><is><t>${value}</t></is></c>`)).join('')}</row>`)
    .join('')
  const parts = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook ${NS}><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `${HEAD}<worksheet ${NS}><sheetData>${data}</sheetData></worksheet>`,
  }
  return { name, mimeType: '', buffer: Buffer.from(zipSync(Object.fromEntries(Object.entries(parts).map(([path, text]) => [path, strToU8(text)])))) }
}

const plain = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(([, text = '']) => text).join('').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&')

/** Os valores da primeira aba, linha por linha (a célula vazia é `null`; a fórmula vale o resultado gravado). */
export function readSheet(bytes: Uint8Array): Value[][] {
  const parts = unzipSync(bytes)
  const text = (path: string) => strFromU8(parts[path] ?? new Uint8Array())
  const strings = [...text('xl/sharedStrings.xml').matchAll(/<si>(.*?)<\/si>/gs)].map(([, inner = '']) => plain(inner))
  return [...text('xl/worksheets/sheet1.xml').matchAll(/<row [^>]*?(?:\/>|>(.*?)<\/row>)/gs)].map(([, inner = '']) => {
    const row: Value[] = []
    for (const [, attributes = '', content = ''] of inner.matchAll(/<c ([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      const column = (/r="([A-Z]+)\d+"/.exec(attributes)?.[1] ?? 'A').split('').reduce((sum, char) => sum * 26 + char.charCodeAt(0) - 64, 0) - 1
      const type = /t="(\w+)"/.exec(attributes)?.[1]
      const value = /<v>([^<]*)<\/v>/.exec(content)?.[1]
      while (row.length < column) row.push(null)
      row[column] = type === 'inlineStr' ? plain(content) : value === undefined ? null : type === 's' ? (strings[Number(value)] ?? null) : type === undefined || type === 'n' ? Number(value) : value
    }
    return row
  })
}
