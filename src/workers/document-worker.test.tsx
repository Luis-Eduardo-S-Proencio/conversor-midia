import { describe, expect, it } from 'vitest'
import rightToLeftUrl from '../../tests/fixtures/documents/direita-esquerda.pdf?url'
import formulasUrl from '../../tests/fixtures/documents/formulas.pdf?url'
import { detectImageType } from '../core/image/signature'
import { readDocx, type DocxContent } from '../test/docx-reader'
import { PdfPage, buildPdf, courierWidth, flatImage, type PdfOptions } from '../test/pdf-builder'
import { DocumentJobError, runDocumentJob } from './document-client'
import type { PdfToWordOutput } from './document-protocol'

// Worker e leitor de PDF reais, no Chromium: o PDF é montado aqui e o .docx é lido por fora do código que o gerou.

const A4 = () => new PdfPage(595, 842)

const file = (pages: readonly PdfPage[], options?: PdfOptions) => new File([buildPdf(pages, options)], 'teste.pdf', { type: 'application/pdf' })

async function convert(pages: readonly PdfPage[], options?: PdfOptions): Promise<PdfToWordOutput & { docx: DocxContent }> {
  const output = await runDocumentJob({ kind: 'pdf-to-word', file: file(pages, options) })
  return { ...output, docx: await readDocx(output.blob) }
}

const texts = (docx: DocxContent) => docx.paragraphs.map((paragraph) => paragraph.text).filter((text) => text !== '')

/** O texto de `tests/fixtures/documents/direita-esquerda.pdf` (gravado pelo Word 16, com Arial), como foi escrito. */
const RTL = {
  title: 'מסמך לדוגמה',
  hebrew: 'זהו מסמך לדוגמה בעברית. הטקסט נכתב מימין לשמאל וכולל מספרים כמו 2026 ו-12:30, מילים באנגלית כמו PDF ו-Word, וסוגריים (כמו כאן). הפסקה ארוכה מספיק כדי לעבור לשורה הבאה ולבדוק שהשורות מתחברות לפסקה אחת.',
  arabic: 'هذا مستند تجريبي باللغة العربية. يكتب النص من اليمين إلى اليسار، ويتضمن أرقاما مثل 2026 ونسبة 50%، وكلمة إنجليزية مثل PDF.',
  english: 'The Hebrew word שלום means peace, and the Arabic word سلام too.',
}

const SENTENCE = 'O presente instrumento tem por objeto a prestacao de servicos de manutencao'

/** Parágrafo de várias linhas em Courier 10 (75 letras por linha, até x = 522). */
function writeBody(page: PdfPage, y: number, count = 3): PdfPage {
  for (let index = 0; index < count; index += 1) page.text(index === count - 1 ? 'preventiva e corretiva.' : SENTENCE, 72, y + index * 12)
  return page
}

/** Código do erro (ou o nome, no cancelamento); `null` quando deu certo. */
const error = async (job: Promise<unknown>) => job.then(() => null, (reason: unknown) => (reason instanceof DocumentJobError ? reason.code : reason instanceof DOMException ? reason.name : String(reason)))

describe('abrir', () => {
  it('diz quantas páginas há e mostra a primeira', async () => {
    const { info } = await runDocumentJob({ kind: 'inspect', file: file([writeBody(A4(), 100), writeBody(A4(), 100)]) })
    expect(info.pages).toBe(2)
    expect(info.hasText).toBe(true)
    if (!info.firstPage) throw new Error('sem a primeira página')
    const bitmap = await createImageBitmap(info.firstPage)
    expect(bitmap.height / bitmap.width).toBeCloseTo(842 / 595, 2)
  })

  it('a primeira página desenhada tem o texto (pixels escuros sobre o papel branco)', async () => {
    const { info } = await runDocumentJob({ kind: 'inspect', file: file([A4().rect(0, 0, 595, 421, 'CC0000').text('texto', 72, 600, { size: 40 })]) })
    if (!info.firstPage) throw new Error('sem a primeira página')
    const bitmap = await createImageBitmap(info.firstPage)
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    context?.drawImage(bitmap, 0, 0)
    const at = (x: number, y: number) => Array.from(context?.getImageData(Math.round(bitmap.width * x), Math.round(bitmap.height * y), 1, 1).data ?? []).slice(0, 3)
    expect(at(0.5, 0.2)).toEqual([204, 0, 0])
    expect(at(0.9, 0.9)).toEqual([255, 255, 255])
  })

  it('PDF com senha e corrompido: cada um com o seu motivo; sem texto abre, e a conversão para Word recusa', async () => {
    expect(await error(runDocumentJob({ kind: 'inspect', file: file([writeBody(A4(), 100)], { locked: true }) }))).toBe('password')
    expect(await error(runDocumentJob({ kind: 'inspect', file: new Blob(['%PDF-1.7\nisto não é um PDF de verdade']) }))).toBe('read-failed')
    const scanned = A4().image(flatImage(4, 4, [120, 120, 120]), 0, 0, 595, 842)
    // O Converter PDF leva o escaneado ao PowerPoint e a imagens: abrir não recusa, só avisa que não há texto.
    expect((await runDocumentJob({ kind: 'inspect', file: file([scanned]) })).info.hasText).toBe(false)
    expect(await error(runDocumentJob({ kind: 'pdf-to-word', file: file([scanned]) }))).toBe('no-text')
  })

  it('PDF cortado no meio ainda abre se der para recuperar, ou explica; nunca trava', async () => {
    const whole = buildPdf([writeBody(A4(), 100)])
    const result = await error(runDocumentJob({ kind: 'pdf-to-word', file: new Blob([whole.slice(0, Math.floor(whole.length * 0.6))]) }))
    expect(result === null || ['read-failed', 'no-text', 'unexpected'].includes(result ?? '')).toBe(true)
  })
})

describe('PDF → Word', () => {
  it('parágrafos de verdade, com negrito, cor e tamanho', async () => {
    const page = writeBody(A4().text('Contrato', 72, 60, { font: 'Helvetica-Bold', size: 20 }), 100)
    page.text('Valor:', 72, 180).text('importante', 72 + courierWidth('Valor: '), 180, { font: 'Helvetica-Bold', color: 'CC0000' })
    const { docx, pages, notes } = await convert([page])
    expect(pages).toBe(1)
    expect(notes).toEqual({ scannedPages: 0, drawingPages: 0, missingImages: 0 })
    expect(texts(docx)).toEqual(['Contrato', `${SENTENCE} ${SENTENCE} preventiva e corretiva.`, 'Valor: importante'])
    expect(docx.paragraphs[0]?.style).toBe('Heading1')
    const [label, strong] = docx.paragraphs.at(-1)?.runs ?? []
    expect(label?.bold).toBe(false)
    expect(strong).toMatchObject({ text: 'importante', bold: true, color: 'CC0000' })
  })

  it('o texto base do documento é o mais usado (Courier 10)', async () => {
    const { docx } = await convert([writeBody(A4(), 100)])
    expect(docx.text('word/styles.xml')).toContain('w:ascii="Courier New"')
    expect(docx.text('word/styles.xml')).toMatch(/<w:sz w:val="20"\/>/)
  })

  it('acentos e símbolos', async () => {
    const { docx } = await convert([writeBody(A4().text('Ação, coração & “<b>” não é marcação'.replace('“', '"').replace('”', '"'), 72, 60), 100)])
    expect(texts(docx)[0]).toBe('Ação, coração & "<b>" não é marcação')
  })

  it('lista com marcadores e lista numerada', async () => {
    const page = writeBody(A4(), 300)
    ;['Primeiro', 'Segundo'].forEach((item, index) => page.text('•', 72, 100 + index * 14).text(item, 90, 100 + index * 14))
    ;['Um', 'Dois', 'Três'].forEach((item, index) => page.text(`${index + 1}.`, 72, 150 + index * 14).text(item, 96, 150 + index * 14))
    const { docx } = await convert([page])
    expect(texts(docx).slice(0, 5)).toEqual(['Primeiro', 'Segundo', 'Um', 'Dois', 'Três'])
    const ids = docx.paragraphs.slice(0, 5).map((paragraph) => paragraph.numbering)
    expect(ids[0]).toBe(ids[1])
    expect(ids[2]).toBe(ids[4])
    expect(ids[0]).not.toBe(ids[2])
    expect(docx.text('word/numbering.xml')).toContain('w:numFmt w:val="decimal"')
  })

  it('tabela com linhas: células, mesclagem não inventada e bordas', async () => {
    const page = writeBody(A4(), 60).grid([72, 250, 400, 522], [120, 140, 160])
    page.text('Produto', 78, 134).text('Qtd', 256, 134).text('Valor', 406, 134).text('Caneta', 78, 154).text('10', 256, 154).text('R$ 35,00', 406, 154)
    const { docx } = await convert([page])
    expect(docx.tables).toEqual([[['Produto', 'Qtd', 'Valor'], ['Caneta', '10', 'R$ 35,00']]])
    expect(docx.text('word/document.xml').match(/<w:tcBorders>/g)).toHaveLength(6)
  })

  it('link, com o endereço', async () => {
    const page = writeBody(A4().text('Visite o site', 72, 60).link('https://exemplo.com/', 72 + courierWidth('Visite o '), 50, 72 + courierWidth('Visite o site'), 63), 100)
    const { docx } = await convert([page])
    expect(docx.text('word/_rels/document.xml.rels')).toContain('Target="https://exemplo.com/" TargetMode="External"')
    expect(docx.document.getElementsByTagName('w:hyperlink')[0]?.textContent).toBe('site')
  })

  it('figura: o arquivo certo, do tamanho que tinha na página, uma vez só', async () => {
    const picture = flatImage(40, 20, [255, 0, 0], [0, 0, 255])
    const page = writeBody(A4().image(picture, 200, 60, 360, 140), 200).image(picture, 200, 260, 360, 340)
    const { docx, notes } = await convert([page])
    expect(notes.missingImages).toBe(0)
    const media = docx.files.filter((path) => path.startsWith('word/media/'))
    expect(media).toEqual(['word/media/image1.png'])
    const data = docx.bytes('word/media/image1.png')
    expect(detectImageType(data)).toEqual({ kind: 'supported', format: 'png' })
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]))
    expect([bitmap.width, bitmap.height]).toEqual([40, 20])
    const canvas = new OffscreenCanvas(40, 20)
    const context = canvas.getContext('2d')
    context?.drawImage(bitmap, 0, 0)
    expect(Array.from(context?.getImageData(5, 10, 1, 1).data ?? [])).toEqual([255, 0, 0, 255])
    expect(Array.from(context?.getImageData(35, 10, 1, 1).data ?? [])).toEqual([0, 0, 255, 255])
    expect(docx.text('word/document.xml')).toContain(`<wp:extent cx="${160 * 12700}" cy="${80 * 12700}"/>`)
  })

  it('desenho vetorial vira figura, com as cores dele', async () => {
    const page = writeBody(A4().blob(250, 120, 40, '00AA00').blob(330, 120, 40, 'AA00AA'), 260)
    const { docx, notes } = await convert([page])
    expect(notes.drawingPages).toBe(0)
    const [path] = docx.files.filter((name) => name.startsWith('word/media/'))
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(docx.bytes(path ?? ''))]))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    context?.drawImage(bitmap, 0, 0)
    const at = (x: number) => Array.from(context?.getImageData(Math.round(bitmap.width * x), Math.round(bitmap.height / 2), 1, 1).data ?? []).slice(0, 3)
    expect(at(0.25)).toEqual([0, 170, 0])
    expect(at(0.75)).toEqual([170, 0, 170])
  })

  it('degradê: atrás do texto é o fundo dele, na cor média; sozinho, uma figura com as duas cores', async () => {
    const page = writeBody(A4().gradient(72, 88, 522, 108, '000000', 'FFFFFF').text('Titulo da faixa', 80, 102).gradient(100, 400, 300, 500, 'FF0000', '0000FF'), 160)
    const { docx, notes } = await convert([page])
    expect(notes.drawingPages).toBe(0)
    expect(docx.text('word/document.xml')).toContain('w:fill="808080"')
    const [path] = docx.files.filter((name) => name.startsWith('word/media/'))
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(docx.bytes(path ?? ''))]))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    context?.drawImage(bitmap, 0, 0)
    const at = (y: number) => Array.from(context?.getImageData(Math.round(bitmap.width / 2), Math.round(bitmap.height * y), 1, 1).data ?? [])
    const [top, bottom] = [at(0.1), at(0.9)]
    expect((top[0] ?? 0) - (top[2] ?? 0)).toBeGreaterThan(150)
    expect((bottom[2] ?? 0) - (bottom[0] ?? 0)).toBeGreaterThan(150)
  })

  it('quadrados coloridos viram formas do Word, no lugar deles', async () => {
    const page = writeBody(writeBody(A4(), 100).rect(72, 200, 172, 260, '4472C4').rect(200, 200, 300, 260, 'ED7D31'), 320)
    const { docx } = await convert([page])
    const xml = docx.text('word/document.xml')
    expect(xml.match(/<wps:wsp>/g)).toHaveLength(2)
    expect(xml).toMatch(/<wp:posOffset>914400<\/wp:posOffset><\/wp:positionH>.*?<wp:posOffset>2540000<\/wp:posOffset>.*?srgbClr val="4472C4"/)
    expect(texts(docx)).toHaveLength(2)
  })

  it('gráfico de colunas vira uma figura, com as colunas e os rótulos dentro dela', async () => {
    const page = writeBody(A4(), 100)
    for (let y = 300; y <= 460; y += 40) page.line(120, y, 300, y)
    for (const [index, height] of [60, 120, 90, 150].entries()) page.rect(130 + index * 40, 460 - height, 150 + index * 40, 460, '4472C4').text('T' + (index + 1), 134 + index * 40, 472)
    const { docx } = await convert([writeBody(page, 520)])
    expect(texts(docx).join(' ')).not.toContain('T1')
    const media = docx.files.filter((name) => name.startsWith('word/media/'))
    expect(media).toHaveLength(1)
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(docx.bytes(media[0] ?? ''))]))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    context?.drawImage(bitmap, 0, 0)
    const { data = [] } = context?.getImageData(0, 0, bitmap.width, bitmap.height) ?? {}
    let blue = 0
    for (let at = 0; at < data.length; at += 4) if (data[at] === 0x44 && data[at + 1] === 0x72 && data[at + 2] === 0xc4) blue += 1
    // As quatro colunas somam 8.400 pontos quadrados em uns 180 x 180.
    expect(blue / (bitmap.width * bitmap.height)).toBeGreaterThan(0.15)
  })

  it('nota de rodapé vira nota do Word: o texto sai do corpo e a chamada fica na frase', async () => {
    const phrase = 'Frase com uma nota.'
    const page = writeBody(A4().text(phrase, 72, 100).text('1', 72 + courierWidth(phrase), 96, { size: 6 }), 130).line(72, 740, 216, 740).text('1', 72, 749, { size: 6 }).text('O texto da nota.', 77, 752, { size: 9 })
    const { docx } = await convert([page])
    expect(texts(docx).join(' ')).not.toContain('O texto da nota.')
    expect(docx.text('word/document.xml')).toContain('<w:footnoteReference w:id="1"/>')
    expect(docx.text('word/footnotes.xml')).toContain('O texto da nota.')
  })

  it('folha deitada e tamanho da página', async () => {
    const { docx } = await convert([new PdfPage(842, 595).text(SENTENCE, 72, 100).text('Fim.', 72, 130)])
    expect(docx.text('word/document.xml')).toContain('<w:pgSz w:w="16840" w:h="11900" w:orient="landscape"/>')
  })

  it('página com o texto todo em pé é lida girada', async () => {
    const page = A4()
    for (let index = 0; index < 4; index += 1) page.text(SENTENCE, 100 + index * 14, 700, { upwards: true })
    const { docx } = await convert([page])
    expect(docx.text('word/document.xml')).toContain('w:orient="landscape"')
    expect(texts(docx).join(' ')).toContain(SENTENCE)
  })

  it('cabeçalho, rodapé e número de página', async () => {
    const pages = [1, 2, 3].map((number) => {
      const page = A4().text('Escritorio Modelo', 72, 40)
      writeBody(page, 120)
      page.text(`Assunto ${['primeiro', 'segundo', 'terceiro'][number - 1]}`, 72, 300)
      return page.text(`Pagina ${number} de 3`, 420, 810)
    })
    const { docx } = await convert(pages)
    expect(docx.text('word/header1.xml')).toContain('Escritorio Modelo')
    expect(docx.text('word/footer1.xml')).toContain(' PAGE ')
    expect(docx.text('word/footer1.xml')).toContain(' NUMPAGES ')
    expect(texts(docx).join()).not.toContain('Escritorio')
  })

  it('escaneado com reconhecimento de texto: sai o texto, sem a foto da página', async () => {
    const page = A4().image(flatImage(8, 8, [200, 200, 200]), 0, 0, 595, 842)
    for (let index = 0; index < 3; index += 1) page.text(SENTENCE, 72, 100 + index * 12, { hidden: true })
    const { docx, notes } = await convert([page])
    expect(texts(docx).join(' ')).toContain(SENTENCE)
    expect(docx.files.some((path) => path.startsWith('word/media/'))).toBe(false)
    expect(notes.scannedPages).toBe(0)
  })

  it('página escaneada no meio: entra como figura e a nota avisa', async () => {
    const { docx, notes } = await convert([writeBody(A4(), 100), A4().image(flatImage(8, 8, [200, 200, 200]), 0, 0, 595, 842)])
    expect(notes.scannedPages).toBe(1)
    expect(docx.files).toContain('word/media/image1.png')
  })

  it('hebraico e árabe (PDF do Word): na ordem de leitura, em parágrafos da direita para a esquerda', async () => {
    const pdf = await (await fetch(rightToLeftUrl)).blob()
    const output = await runDocumentJob({ kind: 'pdf-to-word', file: new File([pdf], 'direita-esquerda.pdf', { type: 'application/pdf' }) })
    const docx = await readDocx(output.blob)
    const written = docx.paragraphs.filter((paragraph) => paragraph.text !== '')
    expect(written.map((paragraph) => paragraph.text)).toEqual([RTL.title, RTL.hebrew, RTL.arabic, RTL.english])
    expect(written.map((paragraph) => paragraph.bidi)).toEqual([true, true, true, false])
    // Encostados no começo, à direita ("left", o padrão, num parágrafo da direita para a esquerda); nenhum do lado errado.
    // O parágrafo em hebraico é o único justificado, como no original.
    expect(written.map((paragraph) => [paragraph.style, paragraph.align])).toEqual([
      ['Heading1', null],
      [null, 'both'],
      [null, null],
      [null, null],
    ])
    // O que tem hebraico vai marcado como da direita para a esquerda; o latim ("PDF"), não.
    const runs = written[1]?.runs ?? []
    expect(runs.filter((run) => /\p{Script=Hebrew}/u.test(run.text)).every((run) => run.rtl)).toBe(true)
    expect(runs.filter((run) => /^[\s\p{Script=Latin}\p{P}\d]+$/u.test(run.text) && /\p{L}/u.test(run.text)).every((run) => !run.rtl)).toBe(true)
  })

  it('equações em destaque (PDF do Word) viram figura no lugar delas; a do meio da frase continua texto', async () => {
    const pdf = await (await fetch(formulasUrl)).blob()
    const output = await runDocumentJob({ kind: 'pdf-to-word', file: new File([pdf], 'formulas.pdf', { type: 'application/pdf' }) })
    const docx = await readDocx(output.blob)
    expect(docx.files.filter((path) => path.startsWith('word/media/'))).toHaveLength(2)
    const xml = docx.text('word/document.xml')
    const at = (text: string) => xml.indexOf(text)
    const [first, second] = [...xml.matchAll(/<w:drawing>/g)].map((match) => match.index)
    expect(at('As raízes')).toBeGreaterThan(0)
    expect(first).toBeGreaterThan(at('As raízes'))
    expect(at('A soma dos primeiros')).toBeGreaterThan(first ?? Number.POSITIVE_INFINITY)
    expect(second).toBeGreaterThan(at('A soma dos primeiros'))
    expect(at('No triângulo retângulo')).toBeGreaterThan(second ?? Number.POSITIVE_INFINITY)
    // Nada das equações em destaque sobrou como texto solto.
    const written = texts(docx).join('\n')
    expect(written).not.toMatch(/4\u{1D44E}\u{1D450}|∑|\u{1D45B}\(\u{1D45B}/u)
    // A do meio da frase: o texto todo, com os expoentes.
    const sentence = docx.paragraphs.find((paragraph) => paragraph.text.startsWith('No triângulo'))
    expect(sentence?.text.replace(/\s/g, '')).toBe('Notriânguloretângulo,vale\u{1D44E}2+\u{1D44F}2=\u{1D450}2,emquecéoladomaior.')
    expect(sentence?.runs.filter((run) => run.text === '2')).toHaveLength(3)
  })

  it('idioma declarado no PDF vale para o corretor', async () => {
    const { docx } = await convert([writeBody(A4(), 100)], { language: 'en-GB' })
    expect(docx.text('word/styles.xml')).toContain('w:lang w:val="en-GB"')
  })

  it('sem dados do arquivo original (autor, programa, datas)', async () => {
    const { docx } = await convert([writeBody(A4(), 100)])
    expect(docx.files.some((path) => path.startsWith('docProps/'))).toBe(false)
  })

  it('a prévia traz o começo do documento e as figuras dele', async () => {
    const { preview } = await convert([writeBody(A4().image(flatImage(4, 4, [1, 2, 3]), 200, 40, 260, 80), 120)])
    expect(preview.truncated).toBe(false)
    expect(preview.images).toHaveLength(1)
    expect(preview.blocks.length).toBeGreaterThan(1)
  })

  it('progresso crescente', async () => {
    const values: number[] = []
    await runDocumentJob({ kind: 'pdf-to-word', file: file(Array.from({ length: 40 }, () => writeBody(A4(), 100, 30))) }, { onProgress: (value) => values.push(value) })
    expect(values.length).toBeGreaterThan(0)
    // Um aviso por página atropelaria a interface.
    expect(values.length).toBeLessThan(40)
    expect(values).toEqual(values.toSorted((a, b) => a - b))
    expect(values.every((value) => value > 0 && value <= 1)).toBe(true)
  })

  it('cancelar rejeita na hora', async () => {
    const controller = new AbortController()
    const job = runDocumentJob({ kind: 'pdf-to-word', file: file(Array.from({ length: 30 }, () => writeBody(A4(), 100, 30))) }, { signal: controller.signal, onProgress: () => controller.abort() })
    expect(await error(job)).toBe('AbortError')
  })
})
