import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { expectPanel, reveal } from './dock.ts'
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
    await expect(page.getByRole('alert')).toContainText('"texto.png" não é de um formato que o Moldak abre')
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
  test('celular: um painel por categoria, cada ferramenta uma vez na tela, sem destaques nem recentes, sem violações nem rolagem lateral', async ({ page }) => {
    await page.goto('/')
    test.skip(!(await isPhone(page)), 'no computador e no tablet, o Início do computador')
    const headings = page.getByRole('main').getByRole('heading', { level: 2 })
    await expect(headings).toHaveText(['Imagens', 'Vídeos', 'PDF e documentos', 'Áudio', 'Utilitários'])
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
    await expect(bar.getByRole('link')).toHaveText(['', '', '', '', '', '']) // só ícones; o nome é do leitor de tela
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

  test('celular: a barra de vidro fica solta do fundo, com seis alvos de toque, de 320 a 430 px', async ({ page }) => {
    await page.goto('/')
    test.skip(!(await isPhone(page)), 'no computador e no tablet, o Início do computador')
    const nav = page.getByRole('navigation', { name: 'Principal' })
    const bar = nav.locator('.bar-glass')
    for (const width of [320, 360, 393, 430]) {
      await page.setViewportSize({ width, height: 780 })
      const box = await bar.boundingBox()
      if (!box) throw new Error('barra ausente')
      expect([box.x, width - box.x - box.width, 780 - box.y - box.height, box.height].map(Math.round), `${width} px`).toEqual([10, 10, 12, 62])
      const links = await nav.getByRole('link').evaluateAll((elements) =>
        elements.map((link) => {
          const { left, right, height } = link.getBoundingClientRect()
          return { left, right, width: right - left, height }
        }),
      )
      expect(links).toHaveLength(6)
      for (const [index, link] of links.entries()) {
        expect(link.height).toBeGreaterThanOrEqual(44)
        expect(link.width, `${width} px, aba ${index}`).toBeGreaterThanOrEqual(44)
        expect(link.right).toBeLessThanOrEqual(box.x + box.width)
        expect(link.left).toBeGreaterThanOrEqual(index === 0 ? box.x : (links[index - 1]?.right ?? 0) - 0.5)
      }
      // A cápsula da aba aberta não encosta na borda da barra.
      const lens = await nav.locator('.bar-lens').evaluate((element) => {
        const column = element.getBoundingClientRect()
        const capsule = parseFloat(getComputedStyle(element, '::before').width)
        return { left: column.left + (column.width - capsule) / 2, height: column.height }
      })
      expect(lens.left - box.x).toBeGreaterThanOrEqual(4)
      expect(Math.round(lens.height)).toBe(52)
      expect(await horizontalOverflow(page)).toBe(0)
    }
  })

  test('celular: o fundo tem a cor da categoria, acompanha a rolagem no Início; no computador, ele é um só, parado, na cor de cada página', async ({ page }) => {
    await page.goto('/')
    const lit = page.locator('.ambient [data-lit]')
    if (!(await isPhone(page))) {
      await expect(page.locator('.ambient')).toHaveCount(1)
      await expect(page.locator('.ambient > *')).toHaveCount(0)
      const light = () => page.locator('.ambient').evaluate((element) => getComputedStyle(element).backgroundImage)
      const home = await light()
      await page.goto('/audio')
      await expect(page.getByRole('heading', { level: 1, name: 'Áudio' })).toBeVisible()
      await expect(page.locator('.ambient')).toHaveCount(1)
      expect(await light()).not.toBe(home)
      return
    }
    await expect(lit).toHaveAttribute('data-ambient', 'image')
    for (const [name, tone] of [
      ['Vídeos', 'video'],
      ['PDF e documentos', 'document'],
      ['Áudio', 'audio'],
      ['Utilitários', 'utility'],
      ['Imagens', 'image'],
    ] as const) {
      await page.getByRole('region', { name, exact: true }).evaluate((panel) => panel.scrollIntoView({ block: 'center' }))
      await expect(lit, name).toHaveAttribute('data-ambient', tone)
      await expect(lit).toHaveCSS('opacity', '1')
    }
    // Na página da categoria, a cor é a dela, e o fundo cobre a tela sem receber o toque.
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Áudio' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Áudio' })).toBeVisible()
    await expect(lit).toHaveAttribute('data-ambient', 'audio')
    const box = await page.locator('.ambient').boundingBox()
    const size = page.viewportSize()
    expect(box).toMatchObject({ x: 0, y: 0, width: size?.width })
    expect(box?.height).toBeGreaterThanOrEqual(size?.height ?? 0)
    expect(await horizontalOverflow(page)).toBe(0)
  })

  test('celular: o fim da página aparece inteiro acima da barra, e o toque ao lado dela é do conteúdo', async ({ page }) => {
    await page.goto('/')
    test.skip(!(await isPhone(page)), 'no computador e no tablet, o Início do computador')
    const bar = page.getByRole('navigation', { name: 'Principal' }).locator('.bar-glass')
    for (const path of ['/', '/imagens', '/utilitarios']) {
      await page.goto(path)
      await page.getByRole('heading', { level: 1 }).waitFor()
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      const top = (await bar.boundingBox())?.y ?? 0
      const last = await page.getByRole('main').evaluate((main) =>
        Math.max(...[...main.querySelectorAll('a, button, p, h2, li')].map((element) => element.getBoundingClientRect().bottom)),
      )
      expect(last, path).toBeLessThanOrEqual(top)
    }
    const beside = await page.evaluate(() => document.elementFromPoint(3, window.innerHeight - 6)?.closest('nav') === null)
    expect(beside).toBe(true)
  })

  test('celular: a marca grande no meio, longe da pesquisa; ao rolar, a pequena assume o cabeçalho', async ({ page }) => {
    await page.goto('/')
    test.skip(!(await isPhone(page)), 'no computador e no tablet, o Início do computador')
    const big = page.getByRole('heading', { level: 1, name: HOME_TITLE })
    const header = page.getByRole('banner')
    const small = header.locator('a:has([data-logo])')
    const opacity = () => small.locator('> span').evaluate((element) => getComputedStyle(element).opacity)
    const offCenter = (box: { x: number; width: number } | null) => Math.abs((box ? box.x + box.width / 2 : 0) - (page.viewportSize()?.width ?? 0) / 2)

    // O nome aparece uma vez só: a do cabeçalho espera escondida, fora do Tab e do leitor de tela.
    await expect(big).toBeVisible()
    await expect(small).toHaveAttribute('inert', '')
    expect(await opacity()).toBe('0')
    // A distância até a pesquisa escolhida pelo usuário (23/12/2026).
    await expect
      .poll(async () => {
        const [brand, field] = [await big.boundingBox(), await page.getByRole('main').getByRole('combobox').boundingBox()]
        return brand && field ? Math.round(field.y - brand.y - brand.height) : 0
      })
      .toBe(36)
    expect(offCenter(await big.boundingBox())).toBeLessThan(1)

    await page.evaluate(() => window.scrollTo(0, 200))
    await expect(small).not.toHaveAttribute('inert')
    await expect.poll(opacity).toBe('1')
    expect(offCenter(await small.boundingBox())).toBeLessThan(1)
    await expectNoAxeViolations(page)

    await page.evaluate(() => window.scrollTo(0, 0))
    await expect.poll(opacity).toBe('0')

    // Nas categorias, a marca do cabeçalho está sempre lá, no mesmo lugar.
    await page.goto('/imagens')
    await expect(header.getByRole('link', { name: 'Moldak', exact: true })).toBeVisible()
    expect(offCenter(await small.boundingBox())).toBeLessThan(1)
  })

  test('celular: dois dedos não ampliam a tela, e um dedo continua rolando; no tablet, ampliam', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'é do toque')
    await page.goto('/documentos')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const phone = await isPhone(page)
    const { x, y } = await page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }))
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: readonly (readonly [number, number])[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([px, py], id) => ({ x: px, y: py, id })) })

    await touch('touchStart', [[x, y + 60]])
    for (let step = 1; step <= 8; step++) await touch('touchMove', [[x, y + 60 - step * 15]])
    await touch('touchEnd', [])
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(40)

    await touch('touchStart', [[x - 20, y], [x + 20, y]])
    for (let step = 1; step <= 8; step++) await touch('touchMove', [[x - 20 - step * 9, y], [x + 20 + step * 9, y]])
    await touch('touchEnd', [])
    const scale = () => page.evaluate(() => visualViewport?.scale ?? 0)
    if (phone) {
      await page.waitForTimeout(300)
      expect(await scale()).toBe(1)
    } else {
      await expect.poll(scale).toBeGreaterThan(1.5)
    }
  })

  test('celular: os nomes das ferramentas não encostam nos vizinhos, no Início e em PDF e documentos', async ({ page }) => {
    await page.goto('/')
    test.skip(!(await isPhone(page)), 'no computador e no tablet, o Início do computador')
    for (const path of ['/', '/documentos']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      for (const width of [360, 393, 412, 430]) {
        await page.setViewportSize({ width, height: 780 })
        const names = await page.locator('main .app-icon + span').evaluateAll((elements) =>
          elements.map((element) => {
            const range = document.createRange()
            range.selectNodeContents(element)
            const { left, right, top } = range.getBoundingClientRect()
            return { name: element.textContent, left, right, top: Math.round(top) }
          }),
        )
        expect(names.length).toBeGreaterThan(8)
        const tight = names.filter((name, index) => {
          const next = names[index + 1]
          return next?.top === name.top && next.left > name.left && next.left - name.right < 7
        })
        expect(tight, `${path} em ${width} px`).toEqual([])
      }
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

  test('computador: a pesquisa e "Abrir arquivo" na mesma linha; ao rolar, a do cabeçalho aparece sem mover nada', async ({ page }) => {
    await page.goto('/')
    test.skip(await isPhone(page), 'no celular, o Início de aplicativo')
    const field = page.getByRole('main').getByRole('combobox', { name: 'Pesquisar ferramentas' })
    const [box, open] = [await field.boundingBox(), await button(page, 'Abrir arquivo').boundingBox()]
    if (!box || !open) throw new Error('A pesquisa e o botão precisam estar na tela.')
    // O botão fica dentro da ponta direita do campo, no meio da altura dele.
    expect(open.x + open.width).toBeLessThan(box.x + box.width)
    expect(open.x).toBeGreaterThan(box.x + box.width / 2)
    expect(Math.abs(open.y + open.height / 2 - (box.y + box.height / 2))).toBeLessThan(1.5)

    const header = page.getByRole('banner')
    const search = header.getByRole('button', { name: 'Pesquisar' })
    const fixed = [header.getByRole('navigation', { name: 'Principal' }), header.getByRole('button', { name: /^Mudar para o tema/ })]
    const places = () => Promise.all(fixed.map(async (item) => (await item.boundingBox())?.x))
    await expect(search).toHaveCount(0)
    // Janela baixa: a página precisa rolar até a pesquisa dela sumir. Com toque, uma tela baixa seria a de um celular deitado.
    const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
    const height = touch ? 800 : 560
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 1280, height })
    const before = await places()
    await page.evaluate(() => window.scrollTo(0, 500))
    await expect(search).toBeVisible()
    expect(await places()).toEqual(before)
    // Nada se sobrepõe, também perto de 1024 px, onde sobra menos espaço.
    for (const width of touch ? [768] : [768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => window.scrollTo(0, 500))
      const row = [header.getByRole('link', { name: /Moldak/ }), fixed[0], search, fixed[1]]
      const boxes = await Promise.all(row.map((item) => item?.boundingBox()))
      for (const [index, next] of boxes.slice(1).entries()) {
        const previous = boxes[index]
        expect((next?.x ?? 0) - ((previous?.x ?? 0) + (previous?.width ?? 0)), `${width} px, item ${index}`).toBeGreaterThanOrEqual(0)
      }
      expect(await horizontalOverflow(page)).toBe(0)
    }
    // Nas outras telas, a navegação fica no mesmo lugar, e a pesquisa já aparece.
    const [nav] = await places()
    await page.goto('/imagens')
    await expect(search).toBeVisible()
    expect((await places())[0]).toBe(nav)
  })

  test('ícone cheio nas telas das ferramentas, na pesquisa e no painel do arquivo apenas no celular', async ({ page }) => {
    await page.goto('/imagens/converter')
    const app = (await isPhone(page)) ? /(^| )app-icon( |$)/ : /(^| )tone-tile( |$)/
    await expect(page.locator('header span[data-tone]').first()).toHaveClass(app)
    // Na área de abrir, o ícone é só do celular: no computador e no tablet, o desenho da categoria.
    await expect(page.locator('[data-open-area]').locator((await isPhone(page)) ? 'span.app-icon' : 'svg.scene')).toBeVisible()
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
    await expect(page.getByRole('heading', { level: 1, name: touch ? 'Moldak' : 'Todas as ferramentas para seus arquivos' })).toBeVisible()
    // Sempre uma navegação à vista: as abas na janela estreita; o cabeçalho com o celular deitado.
    await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(1)
    await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Início' })).toBeVisible()
    await expectNoAxeViolations(page)
    expect(await horizontalOverflow(page)).toBe(0)
  })

  test('cada item leva à ferramenta, que passa a aparecer nas recentes (menos no celular)', async ({ page }) => {
    await page.goto('/')
    const phone = await isPhone(page)
    await page.getByRole('region', { name: phone ? 'Imagens' : 'Em destaque', exact: true }).getByRole('link', { name: /^Comprimir imagem/ }).click()
    await expect(page).toHaveURL(/\/imagens\/comprimir$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Comprimir imagem' })).toBeVisible()
    await page.goto('/')
    const personal = page.getByRole('region', { name: 'Suas ferramentas', exact: true })
    if (phone) {
      await expect(page.getByRole('region', { name: 'Imagens', exact: true })).toBeVisible()
      await expect(personal).toHaveCount(0)
    } else {
      await expect(personal.getByRole('link')).toHaveText([/^Comprimir imagem/])
    }
    // Só o identificador e quantas vezes: nada sobre arquivos.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('media-tools:ferramentas') ?? ''))).toEqual([{ id: 'image-compress', uses: 1 }])
  })

  test('a pesquisa pelo teclado: ↓ escolhe a primeira, ↓ de novo a segunda, e Enter sem escolher abre a primeira', async ({ page }) => {
    const search = page.getByRole('main').getByRole('combobox')
    const options = page.getByRole('option')
    for (const [keys, url] of [
      [['ArrowDown', 'Enter'], /\/imagens\/converter$/],
      [['Enter'], /\/imagens\/converter$/],
      [['ArrowDown', 'ArrowDown', 'ArrowUp', 'Enter'], /\/imagens\/converter$/],
      [['ArrowDown', 'ArrowDown', 'Enter'], /\/imagens\/editar\?painel=recorte$/],
    ] as const) {
      await page.goto('/')
      await search.fill('converter imagem')
      await expect(options.first()).toContainText('Converter imagem')
      await expect(page.getByRole('option', { selected: true })).toHaveCount(0)
      for (const key of keys) await search.press(key)
      await expect(page, keys.join('+')).toHaveURL(url)
    }
  })

  test('a pesquisa com uma letra só já mostra ferramentas', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('main').getByRole('combobox').fill('a')
    await expect(page.getByRole('option').first()).toBeVisible()
    await expect(page.getByText(/Nada encontrado/)).toHaveCount(0)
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
    await expect(first).toContainText('Juntar PDF')
    await expect(first).toContainText('Organizar páginas')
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
    await expect(page.getByRole('heading', { level: 1, name: 'Extrair áudio' })).toBeVisible()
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
    await expect(page.getByRole('button', { name: 'Exportar', exact: true })).toBeVisible({ timeout: OPEN_TIMEOUT })
    await expectPanel(page, 'Enquadramento')
    await expect(await reveal(page.getByRole('radio', { name: '9:16' }))).toBeChecked()
    // 320 × 240 deitado: a área em pé de 9:16 tem a altura inteira.
    await expect(await reveal(page.getByRole('textbox', { name: 'Altura' }))).toHaveValue('240')
  })
})
