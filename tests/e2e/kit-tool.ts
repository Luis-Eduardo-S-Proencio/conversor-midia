/** Auxiliares dos testes das ferramentas do kit (tela padrão): abrir, enviar, processar, baixar e conferir. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

export const documentFixture = (name: string) => fileURLToPath(new URL(`../fixtures/documents/${name}`, import.meta.url))

/** O mesmo arquivo, para ir junto com outros montados na hora. */
export const documentPayload = async (name: string): Promise<Payload> => ({ name, mimeType: '', buffer: await readFile(documentFixture(name)) })

/** Processar documentos, OCR e vídeo leva mais que o padrão dos testes de tela. */
export const RUN_TIMEOUT = 90_000

const consoleErrors = new WeakMap<Page, string[]>()

/** O WebKit acusa isto em qualquer <select> sob CSP, até numa página só com ele: é o estilo interno do motor. */
const SELECT_NOISE = 'Refused to apply a stylesheet'

/** Junta os erros do console e da página: nenhuma ferramenta pode gerar algum. */
export function watchErrors(page: Page): void {
  const errors: string[] = []
  const isWebKit = page.context().browser()?.browserType().name() === 'webkit'
  consoleErrors.set(page, errors)
  page.on('console', (message) => {
    if (message.type() === 'error' && !(isWebKit && message.text().startsWith(SELECT_NOISE))) errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
}

export const errorsOf = (page: Page) => consoleErrors.get(page) ?? []

export async function openTool(page: Page, path: string, heading: string) {
  watchErrors(page)
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible()
  test.skip(!(await page.evaluate(() => typeof OffscreenCanvas !== 'undefined')), 'Este motor não tem OffscreenCanvas (WebKit do Playwright no Windows).')
}

export interface Payload {
  name: string
  mimeType: string
  buffer: Buffer
}

export async function chooseFiles(page: Page, files: string[] | Payload[]) {
  await page.locator('input[type="file"]').first().setInputFiles(files)
}

/** O botão da ação que está visível (painel no computador, barra fixa no celular). */
export const action = (page: Page, name: string | RegExp): Locator => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first()

export interface Downloaded {
  name: string
  bytes: Uint8Array
}

/** Começa, espera terminar e baixa o resultado (o ZIP, com vários arquivos). */
export async function process(page: Page, name: string | RegExp): Promise<Downloaded> {
  const start = action(page, name)
  await expect(start).toBeEnabled({ timeout: RUN_TIMEOUT })
  await start.click()
  // Os botões da lista ("Baixar arquivo.ext") são de cada arquivo: o principal não termina em extensão.
  const download = action(page, /^Baixar(?!.*[.][a-z0-9]{2,12}$)/)
  const failure = page.getByRole('alert')
  await expect(download.or(failure).first()).toBeVisible({ timeout: RUN_TIMEOUT })
  if (await failure.isVisible()) throw new Error(`A ferramenta falhou: ${await failure.innerText()}`)
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
  return { name: file.suggestedFilename(), bytes: new Uint8Array(await readFile(await file.path())) }
}

/** Os arquivos de dentro de um ZIP, sem as pastas. */
export function unzip(bytes: Uint8Array): Record<string, Uint8Array> {
  return Object.fromEntries(Object.entries(unzipSync(bytes)).filter(([name]) => !name.endsWith('/')))
}

export const zipText = (bytes: Uint8Array, path: string): string => {
  const part = unzipSync(bytes)[path]
  if (!part) throw new Error(`Sem ${path} no pacote`)
  return strFromU8(part)
}

export const loadPdf = (bytes: Uint8Array, password?: string) => PDFDocument.load(bytes, { updateMetadata: false, ...(password === undefined ? {} : { password }) })

/** Texto de cada página, por um leitor independente (pdf.js). */
export async function pdfText(bytes: Uint8Array, password?: string): Promise<string[]> {
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0, ...(password === undefined ? {} : { password }) }).promise
  const pages: string[] = []
  for (let number = 1; number <= doc.numPages; number += 1) {
    const { items } = await (await doc.getPage(number)).getTextContent()
    pages.push(items.map((item) => ('str' in item ? item.str : '')).join(' '))
  }
  await doc.loadingTask.destroy()
  return pages
}

export function expectPdf(file: Downloaded) {
  expect(Buffer.from(file.bytes.subarray(0, 5)).toString('latin1')).toBe('%PDF-')
}

/** PDF de teste feito na hora: uma linha de texto por página. */
export async function makePdf(texts: readonly string[], name = 'teste.pdf'): Promise<Payload> {
  const doc = await PDFDocument.create()
  for (const text of texts) doc.addPage([595, 842]).drawText(text, { x: 60, y: 760, size: 18 })
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }
}
