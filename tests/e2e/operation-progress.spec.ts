import { expect, test, type Page } from '@playwright/test'
import { button, expectNoAxeViolations, fileInput, fixture, hasOffscreenCanvas, openImageTool } from './image-tool.ts'
import { documentFixture } from './kit-tool.ts'
import { PHONE_HOME } from '../../src/pages/home/home-layout.ts'
import { horizontalOverflow } from './video-tool.ts'

/**
 * O progresso como a pessoa o vê, do clique ao resultado. Os pedidos aos Workers são segurados por um tempo fixo
 * (`slowDown`): as fotos de teste são pequenas, e sem isso tudo terminaria antes de o painel aparecer.
 */
async function holdWorkers(page: Page) {
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const delay = Number(document.documentElement.dataset.workerDelay ?? 0)
      const deliver = () => {
        Reflect.apply(send, this, args)
        document.documentElement.dataset.workerRequests = String(Number(document.documentElement.dataset.workerRequests ?? 0) + 1)
      }
      if (delay > 0) setTimeout(deliver, delay)
      else deliver()
    }
  })
}

async function open(page: Page) {
  await holdWorkers(page)
  await openImageTool(page, '/imagens/comprimir', 'Comprimir imagem')
  test.skip(!(await hasOffscreenCanvas(page)), 'este motor não tem OffscreenCanvas')
}

const slowDown = (page: Page, ms: number) => page.evaluate((delay) => void (document.documentElement.dataset.workerDelay = String(delay)), ms)

/** Só o painel visível: as ações existem ao lado das opções (computador) e na barra fixa (celular). */
const panel = (page: Page) => page.locator('[data-operation]').filter({ visible: true })

/** Todas as porcentagens que a trilha chegou a ter, na ordem. */
const recordPercents = (page: Page) =>
  page.evaluate(() => {
    const seen: number[] = []
    Object.assign(window, { seenPercents: seen })
    new MutationObserver(() => {
      const value = document.querySelector('[data-operation] [role="progressbar"]')?.getAttribute('aria-valuenow')
      if (value != null && seen.at(-1) !== Number(value)) seen.push(Number(value))
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-valuenow'] })
  })

test.describe('Operação em andamento', () => {
  test('várias imagens: a porcentagem só sobe, nunca chega a 100 antes do resultado, e a tela continua acessível', async ({ page }) => {
    await open(page)
    await fileInput(page).setInputFiles([fixture('foto.jpg'), fixture('quadrantes.png'), fixture('transparente.webp')])
    await expect(button(page, 'Comprimir 3 imagens')).toBeEnabled()
    await recordPercents(page)
    await slowDown(page, 1200)
    await button(page, 'Comprimir 3 imagens').click()

    await expect(panel(page)).toBeVisible()
    await expect(panel(page)).toBeFocused() // o botão sumiu: o teclado continua no painel
    await expect(panel(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', /^[1-9]\d$/)
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
    await slowDown(page, 3000)
    await expectNoAxeViolations(page)
    await slowDown(page, 0)

    await expect(page.getByRole('heading', { name: '3 imagens comprimidas' })).toBeVisible({ timeout: 20_000 })
    await expect(panel(page)).toHaveCount(0)
    const percents = await page.evaluate(() => (window as unknown as { seenPercents: number[] }).seenPercents)
    expect(percents.length).toBeGreaterThan(1)
    expect(percents).toEqual([...percents].sort((a, b) => a - b))
    expect(Math.max(...percents)).toBeLessThan(100)
  })

  test('uma imagem: sem porcentagem inventada; cancelar devolve o foco ao botão, e a resposta atrasada não muda nada', async ({ page }) => {
    await open(page)
    await fileInput(page).setInputFiles(fixture('foto.jpg'))
    await expect(button(page, 'Comprimir')).toBeEnabled()
    await slowDown(page, 1500)
    const sent = await page.locator('html').getAttribute('data-worker-requests')
    await button(page, 'Comprimir').click()

    await expect(panel(page)).toHaveAttribute('data-operation', 'indeterminate')
    await expect(panel(page).getByRole('progressbar')).not.toHaveAttribute('aria-valuenow')
    await expect(panel(page).getByText('%')).toHaveCount(0)
    await button(page, 'Cancelar').press('Enter')
    await expect(page.getByRole('status')).toHaveText('Compressão cancelada.')
    await expect(button(page, 'Comprimir')).toBeFocused()

    // O pedido segurado sai depois do cancelamento: a tela continua como estava.
    await expect(page.locator('html')).not.toHaveAttribute('data-worker-requests', sent ?? '')
    await expect(button(page, 'Comprimir')).toBeEnabled()
    await expect(page.getByRole('heading', { name: 'Imagem comprimida' })).toHaveCount(0)
    await slowDown(page, 0)
    await button(page, 'Comprimir').click()
    await expect(page.getByRole('heading', { name: 'Imagem comprimida' })).toBeVisible({ timeout: 20_000 })
  })

  // Antes, no lugar do botão, o painel saía cortado no fim das opções, com Cancelar fora da tela (28/12/2026).
  for (const { path, file, ready } of [
    { path: '/imagens/melhorar', file: fixture('foto.jpg'), ready: 'Melhorar' },
    { path: '/documentos/proteger', file: documentFixture('relatorio.pdf'), ready: 'Proteger PDF' },
  ]) {
    test(`janela baixa: o progresso fica inteiro na tela, e cancelar volta ao botão (${path})`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'no celular, o painel abre no meio da tela')
      const width = page.viewportSize()?.width ?? 1280
      await page.setViewportSize({ width, height: 640 })
      await holdWorkers(page)
      await page.goto(path)
      await fileInput(page).setInputFiles(file)
      const start = page.getByRole('main').getByRole('button', { name: ready, exact: true })
      await expect(start).toBeVisible()
      if (path === '/documentos/proteger') {
        const passwords = page.getByRole('main').locator('input[type="password"]')
        // O segundo campo só aparece com o primeiro preenchido.
        await passwords.first().fill('Senha-123')
        await passwords.nth(1).fill('Senha-123')
      }
      // Com a inteligência artificial, a pergunta do download viria antes do progresso. No tablet, a janela baixa conta como
      // celular (`PHONE_HOME`): ali é sempre por cálculo, e a escolha não aparece.
      if (path === '/imagens/melhorar' && !(await page.evaluate((query) => matchMedia(query).matches, PHONE_HOME))) await page.getByRole('radio', { name: 'Cálculo' }).click()
      await expect(start).toBeEnabled({ timeout: 15_000 })
      await slowDown(page, 20_000)
      await start.click()

      await expect(panel(page)).toHaveCount(1)
      await expect(panel(page)).toBeFocused()
      await expect(panel(page)).toBeInViewport({ ratio: 1 })
      await expect(button(page, 'Cancelar')).toBeInViewport({ ratio: 1 })
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
      await expectNoAxeViolations(page)
      await button(page, 'Cancelar').press('Enter')
      await expect(start).toBeFocused()
      await expect(start).toBeInViewport({ ratio: 1 })
      await expect(panel(page)).toHaveCount(0)
    })
  }

  test('com "reduzir movimento", o indicador fica parado e o texto continua', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    await fileInput(page).setInputFiles(fixture('foto.jpg'))
    await expect(button(page, 'Comprimir')).toBeEnabled()
    await slowDown(page, 2500)
    await button(page, 'Comprimir').click()
    await expect(panel(page)).toContainText('Em andamento')
    const moving = await panel(page).evaluate((element) => element.getAnimations({ subtree: true }).filter((animation) => animation.effect?.getTiming().iterations === Infinity).length)
    expect(moving).toBe(0)
  })
})
