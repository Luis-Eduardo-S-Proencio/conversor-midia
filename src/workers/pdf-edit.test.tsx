import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFPage } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { duplicatePage, editInput, insertBlank, movePage, startPages, turnPage, type EditPage, type PageElement, type PdfProject } from '../core/pdf/edit'
import { NO_STAMPS } from '../core/pdf/stamps'
import { editPdf } from './pdf/edit'
import { fillFields, readForm } from './pdf/forms'

// A tarefa do Editar PDF, no Chromium: tudo numa passada só, conferido com a pdf-lib e com o texto das páginas.

const SOURCES = [
  { width: 400, height: 400 },
  { width: 400, height: 400 },
  { width: 400, height: 400 },
]
const context = { progress: () => {}, step: () => {} }

/** Três páginas ("A", "B", "C") e um campo de texto na primeira. */
async function makeSource(): Promise<Blob> {
  const doc = await PDFDocument.create()
  for (const text of ['A', 'B', 'C']) doc.addPage([400, 400]).drawText(text, { x: 40, y: 340, size: 24 })
  doc.getForm().createTextField('nome').addToPage(doc.getPage(0), { x: 40, y: 200, width: 200, height: 24 })
  return new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })
}

/** O que a página manda desenhar. */
function pageCode(page: PDFPage): string {
  const contents = page.node.Contents()
  const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => page.doc.context.lookup(ref)) : [contents]
  return streams.flatMap((stream) => (stream instanceof PDFRawStream ? [new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode())] : [])).join('\n')
}

/** Os textos escritos na página (as letras das fontes padrão vão como hexadecimal). */
function pageText(page: PDFPage): string {
  return [...pageCode(page).matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map(([, hex = '']) => new TextDecoder('latin1').decode(Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16)))).join(' ')
}

const text = (id: string, value: string): PageElement => ({ id, kind: 'text', x: 40, y: 40, width: 100, height: 20, text: value, size: 14, color: '#000000', family: 'sans', bold: false, italic: false })

const project = (pages: EditPage[], changes: Partial<PdfProject> = {}): PdfProject => ({ pages, form: { values: {}, flatten: false }, stamps: NO_STAMPS, ...changes })

async function run(source: Blob, edit: PdfProject) {
  const output = await editPdf(editInput(source, edit, 3, { nome: '' }, { fileName: 'teste', date: '03/12/2026' }), context)
  return { ...output, doc: await PDFDocument.load(new Uint8Array(await output.blob.arrayBuffer())) }
}

describe('Editar PDF: uma tarefa com tudo', () => {
  it('páginas novas, item numa cópia, formulário e números juntos', async () => {
    const source = await makeSource()
    const start = startPages(3)
    const [a, , c] = start.map((page) => page.id)
    let pages = movePage(start, c ?? '', 0)
    pages = duplicatePage(pages, a ?? '')
    pages = pages.map((page, index) => (index === 1 ? turnPage(page, 90, SOURCES) : index === 2 ? { ...page, elements: [text('x', 'Olá')] } : page))
    pages = insertBlank(pages, pages[3]?.id ?? '', SOURCES)
    const edit = project(pages, { form: { values: { nome: 'Ana' }, flatten: false }, stamps: { ...NO_STAMPS, numbers: { ...NO_STAMPS.numbers, on: true, style: 'n-total' } } })

    const { doc, lost, failed, replaced } = await run(source, edit)
    expect(doc.getPageCount()).toBe(5)
    expect(doc.getPages().map((page) => page.getRotation().angle)).toEqual([0, 90, 0, 0, 0])
    const texts = doc.getPages().map(pageText)
    expect(texts.map((value) => value.match(/\b[ABC]\b/)?.[0] ?? '')).toEqual(['C', 'A', 'A', 'B', ''])
    // A cópia tem conteúdo próprio: o que foi posto nela não aparece na outra.
    expect(texts[2]).toContain('Olá')
    expect(texts[1]).not.toContain('Olá')
    expect(texts.map((value) => /\d de 5/.exec(value)?.[0])).toEqual(['1 de 5', '2 de 5', '3 de 5', '4 de 5', '5 de 5'])
    // Com as páginas alteradas, o formulário continua formulário, já com a resposta; a página repetida tem o campo dela.
    expect(lost).toEqual([])
    expect(doc.getForm().getFields().map((field) => field.getName())).toEqual(['nome', 'nome (2)'])
    expect(doc.getForm().getTextField('nome').getText()).toBe('Ana')
    expect(doc.getForm().getTextField('nome (2)').getText()).toBe('Ana')
    expect({ failed, replaced }).toEqual({ failed: 0, replaced: 0 })
  })

  it('página girada e duplicada: a cópia sai com o giro dela, e não com o dobro', async () => {
    const start = startPages(3)
    const turned = start.map((page, index) => (index === 0 ? turnPage(page, 90, SOURCES) : page))
    const pages = duplicatePage(turned, turned[0]?.id ?? '')
    const { doc } = await run(await makeSource(), project(pages))
    expect(doc.getPages().map((page) => page.getRotation().angle)).toEqual([90, 90, 0, 0])
  })

  it('só o formulário: o campo continua campo, com a resposta', async () => {
    const { doc, lost } = await run(await makeSource(), project(startPages(3), { form: { values: { nome: 'Ana' }, flatten: false } }))
    expect(lost).toEqual([])
    expect(doc.getForm().getTextField('nome').getText()).toBe('Ana')
  })

  it('travar as respostas: o campo vira texto fixo', async () => {
    const { doc } = await run(await makeSource(), project(startPages(3), { form: { values: { nome: 'Ana' }, flatten: true } }))
    expect(doc.getForm().getFields()).toHaveLength(0)
  })

  it('só giro: o próprio arquivo muda, e o formulário fica', async () => {
    const pages = startPages(3).map((page, index) => (index === 0 ? turnPage(page, -90, SOURCES) : page))
    const { doc, lost } = await run(await makeSource(), project(pages))
    expect(lost).toEqual([])
    expect(doc.getPage(0).getRotation().angle).toBe(270)
    expect(doc.getForm().getFields()).toHaveLength(1)
  })

  it('cabeçalho com as marcas trocadas e letra que não existe vira "?"', async () => {
    const edit = project(startPages(3), { stamps: { ...NO_STAMPS, header: { ...NO_STAMPS.header, on: true, topCenter: '{arquivo} {data} ✓', pages: '2-' } } })
    const { doc, replaced } = await run(await makeSource(), edit)
    const texts = doc.getPages().map(pageText)
    expect(texts[0]).not.toContain('teste')
    expect(texts[1]).toContain('teste 03/12/2026 ?')
    expect(replaced).toBe(1)
  })
})

describe('Editar PDF: traço à mão', () => {
  it('cada traço é um caminho só, com pontas e curvas redondas: com opacidade, os pedaços não se somam', async () => {
    const pages = startPages(3)
    const ink: PageElement = { id: 't', kind: 'ink', x: 40, y: 50, width: 100, height: 80, stroke: '#000000', line: 6, opacity: 0.5, points: [[[0, 0], [0.5, 1], [1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]] }
    const { doc } = await run(await makeSource(), project(pages.map((page, index) => (index === 0 ? { ...page, elements: [ink] } : page))))
    const code = pageCode(doc.getPage(0))
    expect(code.match(/^S$/gm)).toHaveLength(2)
    expect(code).toMatch(/^1 J$/m)
    expect(code).toMatch(/^1 j$/m)
  })
})

describe('Editar PDF: lista que aceita várias respostas', () => {
  async function makeList(many: boolean): Promise<Blob> {
    const doc = await PDFDocument.create()
    const page = doc.addPage([400, 400])
    const list = doc.getForm().createOptionList('áreas')
    list.addOptions(['Obras', 'Saúde', 'Educação'])
    if (many) list.enableMultiselect()
    list.select(many ? ['Obras', 'Educação'] : ['Obras'])
    list.addToPage(page, { x: 40, y: 200, width: 200, height: 80 })
    return new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })
  }

  it('lê todas as marcadas e diz se aceita várias', async () => {
    expect(await readForm({ file: await makeList(true) })).toEqual([expect.objectContaining({ kind: 'list', many: true, value: 'Obras\nEducação' })])
    expect(await readForm({ file: await makeList(false) })).toEqual([expect.objectContaining({ kind: 'list', many: false, value: 'Obras' })])
  })

  it('grava todas as escolhidas; nenhuma limpa o campo', async () => {
    const fill = async (value: string) => {
      const doc = await PDFDocument.load(new Uint8Array(await (await makeList(true)).arrayBuffer()))
      expect(fillFields(doc, { values: { áreas: value }, flatten: false }).failed).toBe(0)
      return doc.getForm().getOptionList('áreas').getSelected()
    }
    expect(await fill('Saúde\nEducação')).toEqual(['Saúde', 'Educação'])
    expect(await fill('')).toEqual([])
  })
})
