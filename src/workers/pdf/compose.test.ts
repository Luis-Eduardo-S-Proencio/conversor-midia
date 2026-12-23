import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString, StandardFonts, degrees, type PDFPage } from '@cantoo/pdf-lib'
import { getDocument, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import type { PageRef } from '../../core/pdf/edit'
import { compose, isSigned, retireSignatures } from './compose'

// Montar PDFs: o que está em volta das páginas acompanha, e nada além do que foi pedido entra. Conferido com a pdf-lib
// e com um leitor independente (pdf.js).

const N = (name: string) => PDFName.of(name)
const ref = (page: number, file = 0, more: Partial<PageRef> = {}): PageRef => ({ file, page, ...more })
const ALL = { attachments: true }

function link(doc: PDFDocument, from: PDFPage, changes: Record<string, unknown>) {
  const annotation = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [40, 40, 200, 60], Border: [0, 0, 0], ...changes } as never)
  const reference = doc.context.register(annotation)
  const list = from.node.lookupMaybe(N('Annots'), PDFArray) ?? doc.context.obj([])
  list.push(reference)
  from.node.set(N('Annots'), list)
}

/** Um PDF com tudo em volta: sumário com links, marcadores, campos, camada desligada, anexo, título e numeração própria. */
async function rich(prefix = 'Página', pages = 4): Promise<PDFDocument> {
  const doc = await PDFDocument.create()
  doc.setTitle(`Relatório ${prefix}`)
  doc.setAuthor('Ana')
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let index = 0; index < pages; index += 1) doc.addPage([400 + index * 10, 500]).drawText(`${prefix} ${index + 1} segredo-${prefix}-${index + 1}`, { x: 40, y: 400, size: 18, font })
  const [first, second, third] = doc.getPages()
  if (!first || !second || !third) throw new Error('páginas')
  // Sumário: um destino direto, um por nome e um endereço da internet.
  link(doc, first, { Dest: [second.ref, 'XYZ', 0, 500, 0] })
  link(doc, first, { A: { S: 'GoTo', D: PDFString.of('capitulo-3') } })
  link(doc, first, { A: { S: 'URI', URI: PDFString.of('https://example.com') } })
  doc.catalog.set(N('Names'), doc.context.obj({ Dests: { Names: [PDFString.of('capitulo-3'), { D: [third.ref, 'Fit'] }] } }))
  // Marcadores: o capítulo 2 tem um filho na página 3.
  const root = doc.context.nextRef()
  const [one, two, inside] = [doc.context.nextRef(), doc.context.nextRef(), doc.context.nextRef()]
  doc.context.assign(one, doc.context.obj({ Title: PDFHexString.fromText('Introdução'), Parent: root, Next: two, Dest: [first.ref, 'Fit'] }))
  doc.context.assign(two, doc.context.obj({ Title: PDFHexString.fromText('Capítulo 2'), Parent: root, Prev: one, First: inside, Last: inside, Count: 1, Dest: [second.ref, 'Fit'] }))
  doc.context.assign(inside, doc.context.obj({ Title: PDFHexString.fromText('Parte 2.1'), Parent: two, A: { S: 'GoTo', D: PDFString.of('capitulo-3') } }))
  doc.context.assign(root, doc.context.obj({ Type: 'Outlines', First: one, Last: two, Count: 3 }))
  doc.catalog.set(N('Outlines'), root)
  // Um campo na primeira página e outro na segunda.
  const form = doc.getForm()
  form.createTextField('nome').addToPage(first, { x: 40, y: 200, width: 200, height: 24 })
  form.createCheckBox('aceito').addToPage(second, { x: 40, y: 200, width: 20, height: 20 })
  form.getTextField('nome').setText(`Fulano ${prefix}`)
  form.getCheckBox('aceito').check()
  // Uma camada desligada.
  const layer = doc.context.register(doc.context.obj({ Type: 'OCG', Name: PDFString.of(`Rascunho ${prefix}`) }))
  doc.catalog.set(N('OCProperties'), doc.context.obj({ OCGs: [layer], D: { OFF: [layer], Order: [layer] } }))
  first.node.lookup(N('Resources'), PDFDict).set(N('Properties'), doc.context.obj({ oc1: layer }))
  await doc.attach(new TextEncoder().encode('dados'), `dados-${prefix}.csv`, { mimeType: 'text/csv' })
  // i, ii, 1, 2...
  doc.catalog.set(N('PageLabels'), doc.context.obj({ Nums: [0, { S: 'r' }, 2, { S: 'D' }] }))
  return doc
}

const reopen = async (doc: PDFDocument) => {
  const bytes = await doc.save({ useObjectStreams: false })
  const reader = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise
  return { bytes, doc: await PDFDocument.load(bytes, { updateMetadata: false }), reader }
}

const texts = async (reader: PDFDocumentProxy) =>
  Promise.all(
    Array.from({ length: reader.numPages }, async (_, index) => {
      const { items } = await (await reader.getPage(index + 1)).getTextContent()
      return items.map((item) => ('str' in item ? item.str : '')).join('')
    }),
  )

/** Para onde vai cada link de uma página: o número da página (a partir de 1) ou o endereço. */
async function links(reader: PDFDocumentProxy, number: number) {
  const annotations = await (await reader.getPage(number)).getAnnotations()
  return Promise.all(
    annotations
      .filter((item: { subtype: string }) => item.subtype === 'Link')
      .map(async (item: { url?: string; dest?: unknown }) => {
        if (item.url) return item.url
        const target = Array.isArray(item.dest) ? item.dest : await reader.getDestination(item.dest as string)
        return (await reader.getPageIndex(target?.[0])) + 1
      }),
  )
}

/** Os arquivos anexados. (O pdf.js devolve um Map, embora os tipos digam objeto.) */
const attachmentsOf = async (reader: PDFDocumentProxy) => [...((await reader.getAttachments()) as unknown as Map<string, { filename: string }> | null)?.values() ?? []].map(({ filename }) => filename)

const outlineOf = async (reader: PDFDocumentProxy) => {
  type Item = { title: string; dest: unknown; items: Item[] }
  const walk = (items: Item[] | null): Promise<unknown[]> =>
    Promise.all((items ?? []).map(async ({ title, dest, items: inside }) => [title, Array.isArray(dest) ? (await reader.getPageIndex(dest[0])) + 1 : null, ...(inside.length > 0 ? [await walk(inside)] : [])]))
  return walk((await reader.getOutline()) as Item[] | null)
}

describe('montar um PDF com páginas de outros', () => {
  it('na ordem nova, links, marcadores, campos, camadas, anexo, título e numeração continuam valendo', async () => {
    const source = await rich()
    const { doc, lost } = await compose([source], [ref(2), ref(0), ref(1), ref(3)], ALL)
    const { reader, doc: read } = await reopen(doc)
    expect((await texts(reader)).map((text) => text.slice(0, 8))).toEqual(['Página 3', 'Página 1', 'Página 2', 'Página 4'])
    expect(lost).toEqual([])
    // Os links do sumário vão para o lugar novo de cada página, e o da internet continua.
    expect(await links(reader, 2)).toEqual([3, 1, 'https://example.com/'])
    expect(await outlineOf(reader)).toEqual([
      ['Introdução', 2],
      ['Capítulo 2', 3, [['Parte 2.1', 1]]],
    ])
    expect(read.getForm().getTextField('nome').getText()).toBe('Fulano Página')
    expect(read.getForm().getCheckBox('aceito').isChecked()).toBe(true)
    const layers = await reader.getOptionalContentConfig()
    expect([...layers].map(([, group]) => (group as { name: string; visible: boolean })).map(({ name, visible }) => [name, visible])).toEqual([['Rascunho Página', false]])
    expect(await attachmentsOf(reader)).toEqual(['dados-Página.csv'])
    expect(read.getTitle()).toBe('Relatório Página')
    expect(read.getAuthor()).toBe('Ana')
    expect(await reader.getPageLabels()).toEqual(['1', 'i', 'ii', '2'])
    expect(read.getPages().map((page) => page.getWidth())).toEqual([420, 400, 410, 430])
  })

  it('extrair uma página não leva as outras escondidas, e o link para a que ficou de fora sai, com aviso', async () => {
    const { doc, lost } = await compose([await rich()], [ref(0)], { attachments: false })
    const { bytes, reader, doc: read } = await reopen(doc)
    expect(reader.numPages).toBe(1)
    expect(await links(reader, 1)).toEqual(['https://example.com/'])
    expect(lost.toSorted()).toEqual(['attachments', 'links'])
    // Só um objeto de página no arquivo inteiro: antes, as páginas ligadas iam junto, sem aparecer.
    expect(new TextDecoder('latin1').decode(bytes).match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
    expect(read.getForm().getFields().map((field) => field.getName())).toEqual(['nome'])
    expect(await outlineOf(reader)).toEqual([['Introdução', 1]])
    expect(await attachmentsOf(reader)).toEqual([])
  })

  it('juntar dois PDFs com os mesmos nomes: nada se mistura', async () => {
    const [a, b] = [await rich('A'), await rich('B', 3)]
    const { doc } = await compose([a, b], [...[0, 1, 2, 3].map((page) => ref(page)), ...[0, 1, 2].map((page) => ref(page, 1))], ALL)
    const { reader, doc: read } = await reopen(doc)
    expect((await texts(reader)).map((text) => text.slice(0, 3))).toEqual(['A 1', 'A 2', 'A 3', 'A 4', 'B 1', 'B 2', 'B 3'])
    // "capitulo-3" existe nos dois: cada sumário vai para o do próprio arquivo.
    expect(await links(reader, 1)).toEqual([2, 3, 'https://example.com/'])
    expect(await links(reader, 5)).toEqual([6, 7, 'https://example.com/'])
    expect((await outlineOf(reader)).map((item) => (item as unknown[])[1])).toEqual([1, 2, 5, 6])
    const form = read.getForm()
    expect(form.getFields().map((field) => field.getName())).toEqual(['nome', 'aceito', 'nome (2)', 'aceito (2)'])
    expect([form.getTextField('nome').getText(), form.getTextField('nome (2)').getText()]).toEqual(['Fulano A', 'Fulano B'])
    expect([...(await reader.getOptionalContentConfig())].map(([, group]) => (group as { visible: boolean }).visible)).toEqual([false, false])
    expect(await attachmentsOf(reader)).toEqual(['dados-A.csv', 'dados-B.csv'])
    expect(await reader.getPageLabels()).toEqual(['i', 'ii', '1', '2', 'i', 'ii', '1'])
  })

  it('página repetida: o mesmo conteúdo, com campos e desenhos próprios', async () => {
    const { doc } = await compose([await rich()], [ref(0), ref(0, 0, { rotation: 90 }), ref(-1), ref(1)], ALL)
    const [first, second] = doc.getPages()
    second?.drawText('SÓ NA CÓPIA', { x: 10, y: 10, size: 10 })
    expect(first?.node.get(N('Annots'))).not.toBe(second?.node.get(N('Annots')))
    const { reader, doc: read } = await reopen(doc)
    const written = await texts(reader)
    expect(written.map((text) => text.includes('SÓ NA CÓPIA'))).toEqual([false, true, false, false])
    expect(written[1]).toContain('Página 1')
    expect(read.getPages().map((page) => page.getRotation().angle)).toEqual([0, 90, 0, 0])
    expect(read.getForm().getFields().map((field) => field.getName())).toEqual(['nome', 'aceito', 'nome (2)'])
    read.getForm().getTextField('nome (2)').setText('Outro')
    expect(read.getForm().getTextField('nome').getText()).toBe('Fulano Página')
    // Os links da cópia vão para as mesmas páginas.
    expect(await links(reader, 2)).toEqual(await links(reader, 1))
  })

  it('o que a página herdava (tamanho, giro, fontes) vai com ela', async () => {
    const source = await PDFDocument.create()
    const page = source.addPage([300, 200])
    page.drawText('herda', { x: 20, y: 100, size: 12 })
    page.setRotation(degrees(90))
    const parent = page.node.Parent()
    for (const name of ['MediaBox', 'Rotate', 'Resources']) {
      const value = page.node.get(N(name))
      if (value) parent?.set(N(name), value)
      page.node.delete(N(name))
    }
    const { doc } = await compose([source], [ref(0), ref(-1)], ALL)
    const { reader, doc: read } = await reopen(doc)
    expect(read.getPage(0).getSize()).toEqual({ width: 300, height: 200 })
    expect(read.getPage(0).getRotation().angle).toBe(90)
    expect((await texts(reader))[0]).toBe('herda')
    // A página em branco tem o tamanho da anterior.
    expect(read.getPage(1).getSize()).toEqual({ width: 300, height: 200 })
  })

  it('grupo de opções (botões de escolha) espalhado em duas páginas: fica só a parte da página que ficou', async () => {
    const source = await PDFDocument.create()
    const pages = [source.addPage([300, 300]), source.addPage([300, 300])]
    const group = source.getForm().createRadioGroup('cor')
    for (const [index, page] of pages.entries()) group.addOptionToPage(['azul', 'verde'][index] ?? '', page, { x: 20, y: 20, width: 20, height: 20 })
    const { doc } = await compose([source], [ref(1)], ALL)
    const { doc: read } = await reopen(doc)
    const [field] = read.getForm().getFields()
    expect(field?.getName()).toBe('cor')
    expect(field?.acroField.getWidgets()).toHaveLength(1)
  })

  it('PDF com marcação de acessibilidade: a árvore fica só com o que está nas páginas', async () => {
    const source = await PDFDocument.create()
    const { context } = source
    const pages = [0, 1, 2].map((index) => {
      const page = source.addPage([300, 300])
      page.node.set(N('StructParents'), PDFNumber.of(index))
      return page
    })
    const [root, body] = [context.nextRef(), context.nextRef()]
    const paragraphs = pages.map((page, index) => context.register(context.obj({ Type: 'StructElem', S: 'P', P: body, Pg: page.ref, K: 0, ActualText: PDFString.of(`paragrafo ${index + 1}`) })))
    context.assign(body, context.obj({ Type: 'StructElem', S: 'Document', P: root, K: paragraphs }))
    context.assign(root, context.obj({ Type: 'StructTreeRoot', K: body, ParentTree: { Nums: paragraphs.flatMap((paragraph, index) => [index, [paragraph]]) }, ParentTreeNextKey: 3 }))
    source.catalog.set(N('StructTreeRoot'), root)
    source.catalog.set(N('MarkInfo'), context.obj({ Marked: true }))

    const { doc, lost } = await compose([source, source], [ref(2), ref(0, 1)], ALL)
    expect(lost).toEqual([])
    const { bytes, doc: read } = await reopen(doc)
    const written = new TextDecoder('latin1').decode(bytes)
    expect(['paragrafo 1', 'paragrafo 2', 'paragrafo 3'].map((text) => written.split(text).length - 1)).toEqual([1, 0, 1])
    const tree = read.catalog.lookup(N('StructTreeRoot'), PDFDict)
    const nums = tree.lookup(N('ParentTree'), PDFDict).lookup(N('Nums'), PDFArray)
    // A posição de cada página na árvore leva ao parágrafo dela.
    for (const [index, text] of ['paragrafo 3', 'paragrafo 1'].entries()) {
      const key = read.getPage(index).node.lookup(N('StructParents'), PDFNumber).asNumber()
      const at = nums.asArray().findIndex((item, position) => position % 2 === 0 && item instanceof PDFNumber && item.asNumber() === key)
      const element = nums.lookup(at + 1, PDFArray).lookup(0, PDFDict)
      expect(element.lookup(N('ActualText'), PDFString).decodeText()).toBe(text)
      expect(element.get(N('Pg'))).toBe(read.getPage(index).ref)
    }
    // Com um PDF sem marcação no meio, nenhuma (o leitor de tela pularia as páginas dele), e a pessoa é avisada.
    const plain = await PDFDocument.create()
    plain.addPage([200, 200])
    const mixed = await compose([source, plain], [ref(0), ref(0, 1)], ALL)
    expect(mixed.lost).toEqual(['tags'])
    expect(mixed.doc.catalog.has(N('StructTreeRoot'))).toBe(false)
  })

  it('assinado: reconhece, e o selo que deixou de valer sai, com o desenho no lugar', async () => {
    const source = await rich()
    expect(isSigned(source)).toBe(false)
    const [page] = source.getPages()
    if (!page) throw new Error('página')
    const appearance = source.context.register(source.context.stream('0 0 1 rg 0 0 100 40 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 100, 40] }))
    const field = source.context.register(source.context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('assinatura'), Rect: [40, 100, 140, 140], P: page.ref, AP: { N: appearance }, V: { Type: 'Sig', Filter: 'Adobe.PPKLite', Contents: PDFHexString.of('00') } }))
    page.node.lookup(N('Annots'), PDFArray).push(field)
    source.catalog.lookup(N('AcroForm'), PDFDict).lookup(N('Fields'), PDFArray).push(field)
    expect(isSigned(source)).toBe(true)
    const { doc } = await compose([source], [ref(1), ref(0)], ALL)
    retireSignatures(doc)
    expect(isSigned(doc)).toBe(false)
    const { doc: read } = await reopen(doc)
    const widget = read.getPage(1).node.lookup(N('Annots'), PDFArray).asArray().map((item) => read.context.lookup(item, PDFDict)).find((item) => item.lookup(N('FT')) === N('Sig'))
    expect(widget?.lookup(N('AP'), PDFDict).get(N('N'))).toBeInstanceOf(PDFRef)
  })

  it('mil páginas com marcadores: rápido e sem estourar a pilha', { timeout: 30_000 }, async () => {
    const source = await PDFDocument.create()
    const root = source.context.nextRef()
    const items = Array.from({ length: 1000 }, () => source.context.nextRef())
    for (const [index, item] of items.entries()) {
      const page = source.addPage([200, 200])
      source.context.assign(item, source.context.obj({ Title: PDFString.of(`m${index}`), Parent: root, Dest: [page.ref, 'Fit'], ...(index > 0 && { Prev: items[index - 1] }), ...(index < 999 && { Next: items[index + 1] }) } as never))
    }
    source.context.assign(root, source.context.obj({ First: items[0], Last: items[999], Count: 1000 } as never))
    source.catalog.set(N('Outlines'), root)
    const { doc } = await compose([source], Array.from({ length: 1000 }, (_, index) => ref(999 - index)), ALL)
    const { reader } = await reopen(doc)
    const outline = await reader.getOutline()
    expect(outline).toHaveLength(1000)
    const [target] = (outline?.[0]?.dest ?? []) as unknown[]
    expect((await reader.getPageIndex(target as never)) + 1).toBe(1000)
  })
})
