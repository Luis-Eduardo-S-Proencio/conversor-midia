import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { button, expectNoAxeViolations, fileInput, fixture } from './image-tool.ts'
import { PHONE_HOME } from '../../src/pages/home/home-layout.ts'
import { HOME_HEADING } from './routes.ts'
import { OPEN_TIMEOUT, canDecodeVideo, horizontalOverflow, trackOutgoingRequests, videoFixture } from './video-tool.ts'

// O Início: pesquisa e "Abrir arquivo" (soltar e colar em qualquer ponto), o painel "O que fazer com este
// arquivo?", a ferramenta escolhida já aberta com o arquivo, as categorias (no celular, um painel
// para cada uma e a barra de baixo), os destaques e as ferramentas da própria pessoa neste aparelho.

const ONE_FILE = 'O que fazer com este arquivo?'
const MANY_FILES = 'O que fazer com estas imagens?'
const HOME_TITLE = HOME_HEADING

/** O Início de aplicativo, só no celular (tela de toque pequena); a mesma regra do site. */
const isPhone = (page: Page) => page.evaluate((query) => matchMedia(query).matches, PHONE_HOME)

const sheet = (page: Page, name = ONE_FILE) => page.getByRole('dialog', { name })
/** Seletor de "Abrir arquivo", que aceita vários de uma vez. */
const multipleInput = (page: Page) => page.locator('input[type="file"][multiple]').first()
const sheetInput = (page: Page) => page.getByRole('dialog').locator('input[type="file"]')

/** Arquivos de teste dentro da página, para soltar ou colar como se viessem do aparelho. */
async function pageFiles(page: Page, paths: readonly { path: string; name: string; type: string }[]) {
  const files = await Promise.all(paths.map(async ({ path, name, type }) => ({ name, type, data: Array.from(await readFile(path)) })))
  return page.evaluateHandle((list) => {
    const transfer = new DataTransfer()
    for (const { name, type, data } of list) transfer.items.add(new File([new Uint8Array(data)], name, { type }))
    return transfer
  }, files)
}

test.describe('Início: abrir foto ou vídeo', () => {
  test('uma foto vai para a ferramenta escolhida já aberta, sem enviar nada', async ({ page, baseURL }) => {
    const outgoing = trackOutgoingRequests(page, baseURL)
    await page.goto('/')
    await fileInput(page).setInputFiles(fixture('foto.jpg'))

    const dialog = sheet(page)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('foto.jpg')).toBeVisible()
    await expect(dialog.getByText('JPG', { exact: true })).toBeVisible()
    await expect(dialog.getByText(/^\d+ × \d+$/)).toBeVisible() // medidas lidas da miniatura
    const tools = dialog.getByRole('link')
    for (const name of ['Converter imagem', 'Comprimir imagem', 'Editar imagem', 'Melhorar imagem', 'Remover fundo', 'Imagens para PDF']) await expect(tools.filter({ hasText: name })).toHaveCount(1)
    await expect(dialog.getByRole('heading', { level: 3 })).toHaveText(['Principais', 'Mais ferramentas'])

    await tools.filter({ hasText: 'Converter imagem' }).click()
    await expect(page).toHaveURL(/\/imagens\/converter$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Converter imagem' })).toBeVisible()
    await expect(page.getByText('foto.jpg', { exact: true }).first()).toBeVisible()
    await expect(button(page, 'Converter')).toBeEnabled()
    expect(outgoing).toEqual([])

    // A ferramenta tomou o lugar do painel no histórico: voltar leva ao início, sem o painel.
    await page.getByRole('button', { name: 'Voltar' }).click()
    await expect(page.getByRole('heading', { level: 1, name: HOME_TITLE })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('várias fotos vão juntas, só para as ferramentas de lote', async ({ page }) => {
    await page.goto('/')
    await multipleInput(page).setInputFiles([fixture('foto.jpg'), fixture('quadrantes.png')])
    const dialog = sheet(page, MANY_FILES)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('2 imagens')).toBeVisible()
    await expect(dialog.getByRole('link', { name: /Remover fundo/ })).toHaveCount(0)
    await expect(dialog.getByRole('link', { name: /^Editar imagem/ })).toBeVisible()

    await dialog.getByRole('link', { name: /^Comprimir imagem/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Comprimir imagem' })).toBeVisible()
    await expect(page.getByText('foto.jpg', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('quadrantes.png', { exact: true }).first()).toBeVisible()
  })

  test('um vídeo: o editor vem recomendado e abre com ele', async ({ page }) => {
    await page.goto('/')
    await fileInput(page).setInputFiles(videoFixture('segundos.mp4'))
    const dialog = sheet(page)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('MP4', { exact: true })).toBeVisible()
    const tools = dialog.getByRole('link')
    // As 4 de vídeo (dividir, unir, enquadrar, legendas e as outras estão dentro do Editar vídeo) e a transcrição.
    await expect(tools).toHaveCount(5)
    await expect(tools.first()).toHaveText(/^Editar vídeo\s*Recomendado/)
    await expect(tools.last()).toHaveText(/^Transcrever vídeo/)

    await tools.first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Editar vídeo' })).toBeVisible()
    await expect(page.getByLabel('Vídeo segundos.mp4, editado')).toBeVisible({ timeout: OPEN_TIMEOUT })
  })

  test('voltar ao início não reabre o arquivo na próxima ferramenta', async ({ page }) => {
    await page.goto('/')
    await fileInput(page).setInputFiles(fixture('foto.jpg'))
    await sheet(page).getByRole('link', { name: /^Converter imagem/ }).click()
    await expect(page.getByText('foto.jpg', { exact: true }).first()).toBeVisible()

    await page.goto('/imagens/comprimir')
    await expect(page.getByRole('heading', { level: 1, name: 'Comprimir imagem' })).toBeVisible()
    await expect(page.getByText('foto.jpg', { exact: true })).toHaveCount(0)
  })

  test('fechar o painel cancela: nenhuma ferramenta recebe o arquivo', async ({ page }) => {
    await page.goto('/')
    await fileInput(page).setInputFiles(fixture('foto.jpg'))
    await sheet(page).getByRole('button', { name: 'Fechar' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.getByRole('main').getByRole('link', { name: /^Converter imagem/ }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Converter imagem' })).toBeVisible()
    await expect(page.getByText('foto.jpg', { exact: true })).toHaveCount(0)
  })

  test('arquivo que não é imagem nem vídeo: explica e continua no início', async ({ page }) => {
    await page.goto('/')
    await fileInput(page).setInputFiles(fixture('texto.png'))
    await expect(page.getByRole('alert')).toContainText('"texto.png" não é de um formato que o Media Tools abre')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('foto e vídeo juntos: pede um tipo só', async ({ page }) => {
    await page.goto('/')
    await multipleInput(page).setInputFiles([fixture('foto.jpg'), videoFixture('segundos.mp4')])
    await expect(page.getByRole('alert')).toContainText('Escolha arquivos de um tipo só')
  })

  test('com o painel aberto: sem violações de acessibilidade nem rolagem lateral; dá para escolher outro', async ({ page }) => {
    await page.goto('/')
    await fileInput(page).setInputFiles(fixture('foto.jpg'))
    await expect(sheet(page)).toBeVisible()
    await expectNoAxeViolations(page)
    expect(await horizontalOverflow(page)).toBe(0)

    await sheetInput(page).setInputFiles(videoFixture('segundos.webm'))
    await expect(sheet(page).getByText('segundos.webm')).toBeVisible()
    await expect(sheet(page).getByText('WEBM', { exact: true })).toBeVisible()
  })

  test('soltar um arquivo em qualquer ponto mostra "Solte para abrir" e abre o painel', async ({ page }) => {
    await page.goto('/')
    const transfer = await pageFiles(page, [{ path: fixture('foto.jpg'), name: 'foto.jpg', type: 'image/jpeg' }])
    await page.dispatchEvent('main', 'dragenter', { dataTransfer: transfer })
    await expect(page.locator('[data-dragover]').filter({ hasText: 'Solte para abrir' })).toBeVisible()

    await page.dispatchEvent('main', 'drop', { dataTransfer: transfer })
    await expect(sheet(page)).toBeVisible()
    await expect(page.locator('div[data-dragover]')).toHaveCount(0)
  })

  test('colar uma imagem (Ctrl+V) abre o painel', async ({ page }) => {
    await page.goto('/')
    const transfer = await pageFiles(page, [{ path: fixture('quadrantes.png'), name: 'image.png', type: 'image/png' }])
    await page.evaluate((data) => {
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    }, transfer)
    await expect(sheet(page)).toBeVisible()
    await expect(sheet(page).getByText('PNG', { exact: true })).toBeVisible()
  })
})

test.describe('Início: ferramentas', () => {
  test('celular: os destaques e um painel por categoria, cada ferramenta uma vez, sem violações nem rolagem lateral', async ({ page }) => {
    await page.goto('/')
    test.skip(!(await isPhone(page)), 'no computador e no tablet, o Início do computador')
    const headings = page.getByRole('main').getByRole('heading', { level: 2 })
    await expect(headings).toHaveText(['Em destaque', 'Imagens', 'Vídeos', 'PDF e documentos', 'Áudio', 'Utilitários'])
    // Os dois editores primeiro e mais seis; nada da própria pessoa num aparelho sem uso.
    const featured = page.getByRole('region', { name: 'Em destaque', exact: true }).getByRole('link')
    await expect(featured).toHaveCount(8)
    await expect(featured.first()).toHaveText(/^Editar imagem/)
    await expect(featured.nth(1)).toHaveText(/^Editar vídeo/)
    await expect(page.getByRole('region', { name: 'Suas ferramentas', exact: true })).toHaveCount(0)
    // Cada ferramenta fica num painel só, e o número do painel é o de ferramentas nele (escondido no celular, lido pelo texto).
    const names: string[] = []
    for (const name of ['Imagens', 'Vídeos', 'PDF e documentos', 'Áudio', 'Utilitários']) {
      const panel = page.getByRole('region', { name, exact: true })
      const links = panel.getByRole('link')
      const count = Number((await panel.getByText(/^\d+ ferramentas$/).textContent())?.match(/\d+/)?.[0])
      await expect(links, name).toHaveCount(count)
      names.push(...(await links.allTextContents()))
    }
    expect(names).toContain('Extrair cores')
    expect(new Set(names).size).toBe(names.length)
    await expectNoAxeViolations(page)
    expect(await horizontalOverflow(page)).toBe(0)
  })

  test('celular: sem filtro no alto; a barra de baixo leva a cada categoria, marca a tela aberta e o voltar funciona', async ({ page }) => {
    await page.goto('/')
    test.skip(!(await isPhone(page)), 'no computador e no tablet, o Início do computador')
    await expect(page.getByRole('radiogroup')).toHaveCount(0)
    const bar = page.getByRole('navigation', { name: 'Principal' })
    await expect(bar).toHaveCount(1)
    await expect(bar.getByRole('link')).toHaveText(['Todas', 'Imagens', 'Vídeos', 'PDF', 'Áudio', 'Utilitários'])
    const all = bar.getByRole('link', { name: 'Todas as ferramentas' })
    await expect(all).toHaveAttribute('aria-current', 'page')

    await bar.getByRole('link', { name: 'Vídeos' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Vídeos' })).toBeVisible()
    await expect(bar.getByRole('link', { name: 'Vídeos' })).toHaveAttribute('aria-current', 'page')
    await expect(all).not.toHaveAttribute('aria-current')

    await page.goBack()
    await expect(page.getByRole('heading', { level: 1, name: HOME_TITLE })).toBeVisible()
    await expect(all).toHaveAttribute('aria-current', 'page')
    await bar.getByRole('link', { name: 'Áudio' }).click()
    await all.click()
    await expect(page.getByRole('heading', { level: 1, name: HOME_TITLE })).toBeVisible()
  })

  test('celular: a barra tem o tamanho de antes e os seis nomes cabem de 320 a 393 px', async ({ page }) => {
    await page.goto('/')
    test.skip(!(await isPhone(page)), 'no computador e no tablet, o Início do computador')
    const bar = page.getByRole('navigation', { name: 'Principal' })
    for (const width of [320, 360, 393]) {
      await page.setViewportSize({ width, height: 780 })
      expect(Math.round((await bar.boundingBox())?.height ?? 0), `${width} px`).toBe(65)
      const links = await bar.getByRole('link').evaluateAll((elements) =>
        elements.map((link) => {
          const box = link.getBoundingClientRect()
          const text = document.createRange()
          text.selectNodeContents(link)
          const inside = text.getBoundingClientRect()
          return { left: box.left, right: box.right, height: box.height, fits: inside.left >= box.left && inside.right <= box.right, font: getComputedStyle(link).fontSize }
        }),
      )
      for (const [index, link] of links.entries()) {
        expect(link.fits, `${width} px, item ${index}`).toBe(true)
        expect(link.font).toBe('12px')
        expect(link.height).toBeGreaterThanOrEqual(44)
        expect(link.right).toBeLessThanOrEqual(width)
        expect(link.left).toBeGreaterThanOrEqual(index === 0 ? 0 : (links[index - 1]?.right ?? 0) - 0.5)
      }
      expect(await horizontalOverflow(page)).toBe(0)
    }
  })

  test('computador: as cinco categorias, com quantas ferramentas cada página mostra, e os destaques, sem violações nem rolagem lateral', async ({ page }) => {
    await page.goto('/')
    test.skip(await isPhone(page), 'no celular, o Início de aplicativo')
    await expect(page.getByRole('heading', { level: 1, name: 'Todas as ferramentas para seus arquivos' })).toBeVisible()
    const categories = page.getByRole('region', { name: 'Categorias', exact: true }).getByRole('link')
    await expect(categories).toHaveText([/^Imagens/, /^Vídeos/, /^PDF e documentos/, /^Áudio/, /^Utilitários/])
    // O número do cartão é o de cartões na página da categoria.
    const count = Number((await categories.first().textContent())?.match(/(\d+) ferramentas/)?.[1])
    await categories.first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Imagens' })).toBeVisible()
    await expect(page.getByRole('main').getByRole('region').getByRole('link')).toHaveCount(count)
    await page.goBack()
    // Os dois editores primeiro e mais seis; nada da própria pessoa num aparelho sem uso.
    const featured = page.getByRole('region', { name: 'Em destaque', exact: true }).getByRole('link')
    await expect(featured).toHaveCount(8)
    await expect(featured.first()).toHaveText(/^Editar imagem/)
    await expect(featured.nth(1)).toHaveText(/^Editar vídeo/)
    await expect(page.getByRole('region', { name: 'Suas ferramentas', exact: true })).toHaveCount(0)
    await expectNoAxeViolations(page)
    expect(await horizontalOverflow(page)).toBe(0)
  })

  test('ícone cheio nas telas das ferramentas, na pesquisa e no painel do arquivo apenas no celular', async ({ page }) => {
    await page.goto('/imagens/converter')
    const app = (await isPhone(page)) ? /(^| )app-icon( |$)/ : /(^| )tone-tile( |$)/
    await expect(page.locator('header span[data-tone]').first()).toHaveClass(app)
    await expect(page.locator('.drop-target > span[aria-hidden="true"]')).toHaveClass(app)
    await page.goto('/')
    await page.getByRole('combobox', { name: 'Pesquisar ferramentas' }).fill('comprimir')
    await expect(page.getByRole('option').first().locator('span[data-tone]')).toHaveClass(app)
    await multipleInput(page).setInputFiles(fixture('foto.jpg'))
    await expect(sheet(page).getByRole('link').first().locator('span[data-tone]')).toHaveClass(app)
    await expectNoAxeViolations(page)
  })

  test('o computador com a janela estreita continua com o Início do computador; o celular deitado, com o de aplicativo', async ({ page }) => {
    const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
    // Janela de computador mais estreita que um tablet; ou o celular deitado, mais largo que 768 px.
    await page.setViewportSize(touch ? { width: 800, height: 360 } : { width: 520, height: 800 })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: touch ? 'Media Tools' : 'Todas as ferramentas para seus arquivos' })).toBeVisible()
    // Sempre uma navegação à vista: as abas na janela estreita; o cabeçalho com o celular deitado.
    await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(1)
    await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Início' })).toBeVisible()
    await expectNoAxeViolations(page)
    expect(await horizontalOverflow(page)).toBe(0)
  })

  test('cada item leva à ferramenta, que passa a aparecer nas recentes', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('region', { name: 'Em destaque', exact: true }).getByRole('link', { name: /^Comprimir imagem/ }).click()
    await expect(page).toHaveURL(/\/imagens\/comprimir$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Comprimir imagem' })).toBeVisible()
    await page.goto('/')
    await expect(page.getByRole('region', { name: 'Suas ferramentas', exact: true }).getByRole('link')).toHaveText([/^Comprimir imagem/])
    // Só o identificador e quantas vezes: nada sobre arquivos.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('media-tools:ferramentas') ?? ''))).toEqual([{ id: 'image-compress', uses: 1 }])
  })

  test('a pesquisa entende pedidos comuns e abre a ferramenta pelo teclado', async ({ page }) => {
    await page.goto('/')
    const search = page.getByRole('combobox')
    // Ctrl+Espaço (ou "/") leva à pesquisa da página, sem abrir a de cima.
    await page.keyboard.press('Control+Space')
    await expect(search).toBeFocused()
    await search.blur()
    await page.keyboard.press('/')
    await expect(search).toBeFocused()
    await expect(search).toHaveValue('')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const first = page.getByRole('option').first()
    for (const [query, tool] of [
      ['transformar PDF em Word', 'PDF para Word'],
      ['diminuir foto', 'Comprimir imagem'],
      ['juntar dois vídeos', 'Unir vídeos'],
      ['reconhecer texto de imagem', 'OCR e extrair conteúdo'],
      ['comprimir vídeo para WhatsApp', 'Comprimir vídeo'],
    ] as const) {
      await search.fill(query)
      await expect(first, query).toContainText(tool)
    }
    await expectNoAxeViolations(page)
    // Uma função dentro de uma ferramenta: aparece com o nome dela e onde fica.
    await search.fill('cortar vídeo')
    await expect(first).toContainText('Cortar vídeo')
    await search.fill('zzzzqq')
    await expect(page.getByRole('option')).toHaveCount(0)
    await search.fill('unir pdf')
    await expect(first).toContainText('Unir PDF')
    await expect(first).toContainText('Organizar PDF')
    await search.press('Enter')
    await expect(page).toHaveURL(/\/documentos\/organizar\?modo=unir$/)
  })

  test('escolher uma função na pesquisa abre a ferramenta no lugar certo', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('combobox').fill('cortar vídeo')
    await page.getByRole('option', { name: /^Cortar vídeo/ }).click()
    await expect(page).toHaveURL(/\/videos\/editar\?painel=edicao$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Editar vídeo' })).toBeVisible()
  })
})

// Endereços com a ferramenta já ajustada continuam valendo (links salvos ou compartilhados).
test.describe('ferramenta já ajustada pelo endereço', () => {
  test('?destino=whatsapp abre o Comprimir vídeo em "Até X MB", ajustado para até 64 MB', async ({ page }) => {
    await page.goto('/videos/comprimir?destino=whatsapp')
    await expect(page.getByRole('heading', { level: 1, name: 'Comprimir vídeo' })).toBeVisible()
    test.skip(!(await canDecodeVideo(page)), 'o navegador de teste não lê vídeo')
    await fileInput(page).setInputFiles(videoFixture('segundos.mp4'))
    await expect(page.getByRole('radio', { name: 'Até X MB' })).toBeChecked({ timeout: OPEN_TIMEOUT })
    await expect(page.getByRole('radiogroup', { name: 'Para enviar por' }).getByRole('radio', { name: 'WhatsApp' })).toBeChecked()
    await expect(page.getByText('64 MB', { exact: true })).toBeVisible()
  })

  test('?formato=pdf abre o Converter com PDF escolhido', async ({ page }) => {
    await page.goto('/imagens/converter?formato=pdf')
    await expect(page.getByRole('heading', { level: 1, name: 'Converter imagem' })).toBeVisible()
    await fileInput(page).setInputFiles(fixture('foto.jpg'))
    await expect(page.getByRole('radio', { name: 'PDF' })).toBeChecked()
  })

  test('?formato=mp3 no endereço do Extrair áudio abre o Converter vídeo em "Apenas áudio", com MP3 escolhido', async ({ page }) => {
    await page.goto('/videos/extrair-audio?formato=mp3')
    await expect(page.getByRole('heading', { level: 1, name: 'Converter vídeo' })).toBeVisible()
    await expect(page).toHaveURL(/\/videos\/converter\?formato=mp3&saida=som$/)
    await fileInput(page).setInputFiles(videoFixture('segundos.mp4'))
    await expect(page.getByRole('radio', { name: 'Apenas áudio' })).toBeChecked({ timeout: OPEN_TIMEOUT })
    const mp3 = page.getByRole('radio', { name: 'MP3' })
    await expect(mp3).toBeVisible({ timeout: OPEN_TIMEOUT })
    test.skip(await mp3.isDisabled(), 'este navegador não gera MP3')
    await expect(mp3).toBeChecked()
  })

  test('?proporcao=9:16 no endereço do Recortar vídeo abre o Enquadramento do Editar vídeo em 9:16, mesmo com o vídeo deitado', async ({ page }) => {
    await page.goto('/videos/recortar?proporcao=9:16')
    await expect(page).toHaveURL(/\/videos\/editar\?.*painel=enquadramento/)
    await expect(page.getByRole('heading', { level: 1, name: 'Editar vídeo' })).toBeVisible()
    test.skip(!(await canDecodeVideo(page)), 'o navegador de teste não lê vídeo')
    await fileInput(page).setInputFiles(videoFixture('quadrantes.mov'))
    await expect(page.getByRole('radio', { name: '9:16' })).toBeChecked({ timeout: OPEN_TIMEOUT })
    // 320 × 240 deitado: a área em pé de 9:16 tem a altura inteira.
    await expect(page.getByRole('textbox', { name: 'Altura' })).toHaveValue('240')
  })
})
