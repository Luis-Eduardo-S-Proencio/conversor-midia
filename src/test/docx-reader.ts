import { strFromU8, unzipSync } from 'fflate'

/** Lê um .docx pelo XML dele, sem usar nada do código que o gerou. Só no navegador (usa o DOMParser). */

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

export interface DocxRun {
  text: string
  bold: boolean
  italic: boolean
  underline: boolean
  color: string | null
  size: number | null
  /** Marcado como da direita para a esquerda (`w:rtl`). */
  rtl: boolean
}

export interface DocxParagraph {
  text: string
  runs: DocxRun[]
  style: string | null
  align: string | null
  numbering: string | null
  /** Parágrafo da direita para a esquerda (`w:bidi`). */
  bidi: boolean
}

export interface DocxContent {
  files: string[]
  document: Document
  paragraphs: DocxParagraph[]
  /** Textos das células, por tabela e por linha. */
  tables: string[][][]
  text: (path: string) => string
  bytes: (path: string) => Uint8Array
}

const child = (element: Element, name: string) => Array.from(element.children).find((item) => item.namespaceURI === W && item.localName === name)
const value = (element: Element | undefined) => element?.getAttributeNS(W, 'val') ?? null
const all = (root: Element | Document, name: string) => Array.from(root.getElementsByTagNameNS(W, name))

const isOn = (properties: Element | undefined, name: string) => {
  const found = properties && child(properties, name)
  return Boolean(found) && value(found) !== '0'
}

function runText(run: Element): string {
  return Array.from(run.children, (item) => (item.localName === 't' ? (item.textContent ?? '') : item.localName === 'tab' ? '\t' : '')).join('')
}

function readParagraph(paragraph: Element): DocxParagraph {
  const properties = child(paragraph, 'pPr')
  const runs = all(paragraph, 'r').map((run): DocxRun => {
    const rPr = child(run, 'rPr')
    const size = value(rPr && child(rPr, 'sz'))
    return { text: runText(run), bold: isOn(rPr, 'b'), italic: isOn(rPr, 'i'), underline: isOn(rPr, 'u'), color: value(rPr && child(rPr, 'color')), size: size === null ? null : Number(size) / 2, rtl: isOn(rPr, 'rtl') }
  })
  const numbering = properties && child(properties, 'numPr')
  return {
    text: runs.map((run) => run.text).join(''),
    runs,
    style: value(properties && child(properties, 'pStyle')),
    align: value(properties && child(properties, 'jc')),
    numbering: value(numbering && child(numbering, 'numId')),
    bidi: isOn(properties, 'bidi'),
  }
}

export async function readDocx(blob: Blob): Promise<DocxContent> {
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  const bytes = (path: string) => {
    const data = files[path]
    if (!data) throw new Error(`Não há ${path} no arquivo`)
    return data
  }
  const text = (path: string) => strFromU8(bytes(path))
  // Todo XML do pacote precisa ser bem formado: o Word recusa o arquivo inteiro por um erro em qualquer parte.
  for (const path of Object.keys(files)) {
    if (!/\.(xml|rels)$/.test(path)) continue
    const error = new DOMParser().parseFromString(text(path), 'application/xml').getElementsByTagName('parsererror')[0]
    if (error) throw new Error(`XML inválido em ${path}: ${error.textContent}`)
  }
  const document = new DOMParser().parseFromString(text('word/document.xml'), 'application/xml')
  return {
    files: Object.keys(files),
    document,
    paragraphs: all(document, 'p').map(readParagraph),
    tables: all(document, 'tbl').map((table) => all(table, 'tr').map((row) => all(row, 'tc').map((cell) => all(cell, 'p').map((item) => readParagraph(item).text).join('\n')))),
    text,
    bytes,
  }
}
