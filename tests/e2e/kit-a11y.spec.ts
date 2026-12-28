import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { zipSync, strToU8 } from 'fflate'
import { makeWav } from './audio.ts'
import { expectNoAxeViolations, fixture } from './image-tool.ts'
import { RUN_TIMEOUT, action, chooseFiles, documentPayload, errorsOf, makePdf, openTool, type Payload } from './kit-tool.ts'
import { horizontalOverflow, smallTouchTargets } from './video-tool.ts'

// As ferramentas do kit com arquivo aberto e com o resultado na tela, e não só vazias (essas são conferidas em
// a11y.spec.ts e layout.spec.ts): sem violações do axe, sem rolagem lateral e, no celular, alvos de 44 px.
// O que cada ferramenta faz com o arquivo é conferido nos testes próprios dela.

test.describe.configure({ timeout: 150_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

/** Imagem feita na hora: fundo branco liso com um quadrado vermelho no meio. */
async function makeImage(page: Page, name = 'alvo.png', side = 240): Promise<Payload> {
  const bytes = await page.evaluate(async (side) => {
    const canvas = new OffscreenCanvas(side, side)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('sem canvas')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, side, side)
    context.fillStyle = '#d02020'
    context.fillRect(side * 0.3, side * 0.3, side * 0.4, side * 0.4)
    return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()))
  }, side)
  return { name, mimeType: 'image/png', buffer: Buffer.from(bytes) }
}

/** Gravação de fala (voz do Windows): a transcrição precisa achar fala para dar resultado. */
const speech = async (name: string): Promise<Payload> => ({ name, mimeType: 'audio/wav', buffer: await readFile(new URL(`../fixtures/audio/${name}`, import.meta.url)) })

const photo = async (): Promise<Payload> => ({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await readFile(fixture('foto.jpg')) })

interface Case {
  path: string
  heading: string
  action: string
  files?: (page: Page) => Promise<Payload[]>
  /** O que falta preencher para começar. */
  fill?: (page: Page) => Promise<void>
  /** O botão da pergunta feita antes de começar (ex.: baixar o modelo de transcrição). */
  confirm?: string
}

const CASES: readonly Case[] = [
  { path: '/imagens/remover-fundo', heading: 'Remover fundo', action: 'Remover fundo', confirm: 'Baixar e remover', files: async (page) => [await makeImage(page)] },
  { path: '/imagens/cores', heading: 'Extrair cores', action: 'Exportar paleta', files: async (page) => [await makeImage(page)] },
  { path: '/imagens/favicon', heading: 'Criar favicon', action: 'Criar ícones', files: async (page) => [await makeImage(page, 'icone.png', 512)] },
  { path: '/imagens/comparar', heading: 'Comparar imagens', action: 'Salvar diferenças', files: async (page) => [await makeImage(page, 'a.png'), await makeImage(page, 'b.png', 200)] },
  { path: '/documentos/converter', heading: 'Converter PDF', action: 'Converter para Word', files: async () => [await makePdf(['Relatório de teste', 'Segunda página'])] },
  { path: '/documentos/organizar?modo=dividir', heading: 'Dividir PDF', action: 'Dividir PDF', files: async () => [await makePdf(['P1', 'P2', 'P3'])] },
  { path: '/documentos/juntar-planilhas', heading: 'Juntar planilhas', action: 'Juntar planilhas', files: async () => [await documentPayload('vendas.xlsx'), await documentPayload('tabela-do-excel.xlsx')] },
  { path: '/documentos/remover-linhas-duplicadas', heading: 'Remover linhas duplicadas', action: 'Remover 2 linhas', files: async () => [await documentPayload('tabela-do-excel.xlsx')] },
  { path: '/documentos/comprimir', heading: 'Comprimir PDF', action: 'Comprimir PDF', files: async () => [await makePdf(['Texto'])] },
  { path: '/documentos/reparar', heading: 'Reparar PDF', action: 'Reparar PDF', files: async () => [await makePdf(['Texto'])] },
  {
    path: '/documentos/proteger',
    heading: 'Proteger PDF',
    action: 'Proteger PDF',
    files: async () => [await makePdf(['Texto'])],
    fill: async (page) => {
      await page.getByLabel('Senha para abrir').fill('segredo123')
      await page.getByLabel('Repita a senha').fill('segredo123')
    },
  },
  { path: '/documentos/ocr?modo=texto', heading: 'OCR e extrair conteúdo', action: 'Extrair texto', files: async () => [await makePdf(['Texto para extrair'])] },
  { path: '/audio/converter', heading: 'Converter áudio', action: 'Converter', files: async () => [makeWav([[440, 1]])] },
  { path: '/audio/comprimir', heading: 'Comprimir áudio', action: 'Comprimir', files: async () => [makeWav([[440, 1]])] },
  { path: '/audio/transcrever', heading: 'Transcrever áudio', action: 'Transcrever', confirm: 'Baixar e transcrever', files: async () => [await speech('fala-curta.wav')], fill: (page) => page.getByRole('radio', { name: 'Normal' }).click() },
  { path: '/utilitarios/qr-code', heading: 'Gerador de QR Code', action: 'Gerar QR Code', fill: (page) => page.getByLabel('Endereço').fill('exemplo.com.br') },
  { path: '/utilitarios/codigo-de-barras', heading: 'Código de barras', action: 'Gerar código', fill: (page) => page.getByLabel('Conteúdo', { exact: true }).fill('590123412345') },
  { path: '/utilitarios/senhas', heading: 'Gerador de senhas', action: 'Salvar em TXT' },
  { path: '/utilitarios/unidades', heading: 'Conversor de unidades', action: 'Baixar tabela' },
  { path: '/utilitarios/informacoes', heading: 'Informações do arquivo', action: 'Salvar relatório', files: async () => [await photo()] },
  {
    path: '/utilitarios/compactar',
    heading: 'Compactar e extrair ZIP',
    action: 'Criar ZIP',
    files: async () => [await photo(), { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('olá') }],
  },
  {
    path: '/utilitarios/compactar?modo=extrair',
    heading: 'Compactar e extrair ZIP',
    action: 'Extrair tudo',
    files: async () => [{ name: 'pacote.zip', mimeType: 'application/zip', buffer: Buffer.from(zipSync({ 'a.txt': strToU8('a'), 'pasta/b.txt': strToU8('b') })) }],
  },
]

/**
 * Percorre a tela com Tab: o controle focado nunca fica coberto, nem em parte, pela barra de ação fixa do celular,
 * pelo cabeçalho nem pela prévia presa no alto (`StickyStage`) (WCAG 2.4.11). Devolve os que ficaram.
 */
async function focusUnderBars(page: Page): Promise<string[]> {
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.scrollTo(0, 0)
  })
  const hidden: string[] = []
  const seen = new Set<string>()
  for (let step = 0; step < 120; step += 1) {
    await page.keyboard.press('Tab')
    const focus = await page.evaluate(() => {
      const active = document.activeElement
      if (!(active instanceof HTMLElement) || active === document.body) return null
      const rect = active.getBoundingClientRect()
      // Coberto = no pedaço em que as caixas se cruzam, o que aparece por cima é a barra (o "Pular para o conteúdo"
      // fica por cima do cabeçalho de propósito).
      const covered = [document.querySelector('[data-action-bar]'), document.querySelector('header'), document.querySelector('[data-sticky-stage]')].some((cover) => {
        if (!cover || cover.contains(active)) return false
        const box = cover.getBoundingClientRect()
        const top = Math.max(rect.top, box.top) + 1
        const bottom = Math.min(rect.bottom, box.bottom) - 1
        if (box.height === 0 || top >= bottom) return false
        const x = Math.min(Math.max(rect.left + rect.width / 2, 1), window.innerWidth - 1)
        const shown = document.elementFromPoint(x, (top + bottom) / 2)
        return shown !== null && cover.contains(shown) && !active.contains(shown)
      })
      const index = [...document.querySelectorAll('*')].indexOf(active)
      return { key: `${index}`, name: active.getAttribute('aria-label') ?? active.textContent?.trim().slice(0, 40) ?? active.tagName, covered }
    })
    if (!focus || seen.has(focus.key)) break
    seen.add(focus.key)
    if (focus.covered) hidden.push(focus.name)
  }
  return hidden
}

async function expectAccessible(page: Page, isMobile: boolean, moment: string) {
  if (isMobile) {
    expect(await focusUnderBars(page), `foco escondido (${moment})`).toEqual([])
    // Rolando, o que passa por baixo da barra fixa aparece: o axe confere o tamanho dos alvos fora dela.
    // (Pelo `style` do elemento: a CSP do site não deixa pôr uma tag de estilo.)
    const bar = page.locator('[data-action-bar]')
    const pinned = (await bar.count()) > 0
    if (pinned) await bar.evaluate((element: HTMLElement) => element.style.setProperty('position', 'static'))
    await expectNoAxeViolations(page)
    if (pinned) await bar.evaluate((element: HTMLElement) => element.style.removeProperty('position'))
  } else await expectNoAxeViolations(page)
  expect(await horizontalOverflow(page), `rolagem lateral (${moment})`).toBe(0)
  if (isMobile) expect(await smallTouchTargets(page), `alvos pequenos (${moment})`).toEqual([])
}

for (const item of CASES) {
  test(`${item.path}: acessível com o arquivo aberto e com o resultado`, async ({ page, isMobile }) => {
    await openTool(page, item.path, item.heading)
    if (item.files) await chooseFiles(page, await item.files(page))
    await item.fill?.(page)
    const start = action(page, item.action)
    await expect(start).toBeEnabled({ timeout: RUN_TIMEOUT })
    await expectAccessible(page, isMobile, 'aberto')

    await start.click()
    if (item.confirm) await page.getByRole('alertdialog').getByRole('button', { name: item.confirm }).click()
    const failure = page.getByRole('alert')
    const download = action(page, /^Baixar(?!.*[.][a-z0-9]{2,12}$)/)
    await expect(download.or(failure).first()).toBeVisible({ timeout: RUN_TIMEOUT })
    if (await failure.isVisible()) throw new Error(`A ferramenta falhou: ${await failure.innerText()}`)
    // O foco vai para o título do resultado, onde estão os botões de baixar.
    await expect(page.locator('h2:focus')).toHaveCount(1)
    await expectAccessible(page, isMobile, 'resultado')
  })
}
