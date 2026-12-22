import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import type { KitFile } from '../../kit/types'
import type { ConvertInfo, ConvertSettings } from './conversions'
import { ImagePagesPreview } from './ImagePagesPreview'

const OPTIONS: ConvertSettings = {
  sheetMode: 'pages', format: 'jpeg', dpi: '150', pages: '', sheetOrientation: 'auto', fitWidth: true, gridLines: false, titles: true,
  pageSize: 'a4', pageOrientation: 'auto', margin: 0, fit: 'contain', perPage: '1', gap: 12, numbers: true, separate: false,
}
const photo = (id: string): KitFile<ConvertInfo> => ({ id, file: new File(['x'], `${id}.jpg`), kind: 'jpeg', status: 'ready', info: { width: 2448, height: 3264 } })

/** A prévia no espaço que ela tem no celular, com as opções rolando embaixo. */
const preview = (changes: Partial<ConvertSettings> = {}) => (
  <div style={{ width: 340, ['--preview-max-h' as string]: '220px', ['--preview-min-h' as string]: '220px' }}>
    <ImagePagesPreview files={[photo('a'), photo('b')]} options={{ ...OPTIONS, ...changes }} />
  </div>
)

/** Um dedo na prévia: cada ponto é `[dx, dy]` a partir de onde tocou, um a cada 16 ms. */
async function swipe(page: Element, path: Array<[number, number]>, end: 'pointerup' | 'pointercancel' = 'pointerup') {
  const { left, top, width, height } = page.getBoundingClientRect()
  const [x, y] = [left + width / 2, top + height / 2]
  const fire = (type: string, [dx, dy]: [number, number]) =>
    page.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, clientX: x + dx, clientY: y + dy }))
  fire('pointerdown', [0, 0])
  for (const point of path) {
    await new Promise((resolve) => setTimeout(resolve, 16))
    fire('pointermove', point)
  }
  fire(end, path.at(-1) ?? [0, 0])
}

describe('arrastar a prévia com o dedo', () => {
  const pageOf = (screen: Awaited<ReturnType<typeof render>>, number: number) => screen.getByRole('img', { name: new RegExp(`^Página ${number} de 2`) })

  it('para a esquerda vai à próxima, para a direita volta, e o contador acompanha', async () => {
    const screen = await render(preview())
    await swipe(pageOf(screen, 1).element(), [[-20, 2], [-80, 4], [-160, 5]])
    await expect.element(pageOf(screen, 2)).toBeVisible()
    await expect.element(screen.getByText('Página 2 de 2')).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled()
    await swipe(pageOf(screen, 2).element(), [[20, 0], [80, 0], [160, 0]])
    await expect.element(pageOf(screen, 1)).toBeVisible()
    // No fim, nada fica fora do lugar nem sobra página vizinha desenhada.
    expect(document.querySelectorAll('[data-page-number]')).toHaveLength(1)
  })

  it('a página acompanha o dedo, com a vizinha ao lado, e só ela conta para o leitor de tela', async () => {
    const screen = await render(preview())
    const page = pageOf(screen, 1).element()
    const before = page.getBoundingClientRect().left
    const dragging = swipe(page, [[-20, 0], [-70, 0], [-120, 0], [-120, 0], [-120, 0], [-120, 0]])
    await expect.poll(() => page.getBoundingClientRect().left - before).toBeLessThan(-80)
    expect(document.querySelectorAll('[data-page-number]')).toHaveLength(2)
    expect(screen.getByRole('img').elements()).toHaveLength(1)
    await dragging
    await expect.element(pageOf(screen, 2)).toBeVisible()
  })

  it('pouco e devagar, para baixo ou interrompido, fica na mesma página', async () => {
    const screen = await render(preview())
    const page = () => pageOf(screen, 1).element()
    const slow = Array.from({ length: 20 }, (_, step): [number, number] => [-9 - step, 0])
    for (const [path, end] of [
      [slow, 'pointerup'],
      [[[-4, 30], [-90, 90], [-200, 160]], 'pointerup'],
      [[[-20, 0], [-160, 0]], 'pointercancel'],
    ] as Array<[Array<[number, number]>, 'pointerup' | 'pointercancel']>) {
      await swipe(page(), path, end)
      await new Promise((resolve) => setTimeout(resolve, 300))
      await expect.element(pageOf(screen, 1)).toBeVisible()
      expect(document.querySelectorAll('[data-page-number]')).toHaveLength(1)
    }
  })

  it('na última página, resiste e volta ao lugar', async () => {
    const screen = await render(preview())
    await screen.getByRole('button', { name: 'Próxima página' }).click()
    const page = pageOf(screen, 2).element()
    const before = page.getBoundingClientRect().left
    await swipe(page, [[-20, 0], [-100, 0], [-200, 0]])
    await expect.poll(() => page.getBoundingClientRect().left).toBeCloseTo(before, 0)
    await expect.element(pageOf(screen, 2)).toBeVisible()
  })
})

describe('ImagePagesPreview', () => {
  it('o número da página dá para ler na prévia pequena do celular, dentro da página, e muda com ela', async () => {
    for (const pageSize of ['a4', 'image'] as const) {
      const screen = await render(preview({ pageSize }))
      const page = screen.getByRole('img', { name: /^Página 1 de 2.*número da página embaixo$/ })
      await expect.element(page).toBeVisible()
      const number = page.element().querySelector('[data-page-number]')
      if (!number) throw new Error('sem número')
      expect(number.textContent).toBe('1')
      expect(Number.parseFloat(getComputedStyle(number).fontSize), pageSize).toBeGreaterThanOrEqual(11)
      const [inner, outer] = [number.getBoundingClientRect(), page.element().getBoundingClientRect()]
      expect(inner.bottom, pageSize).toBeLessThanOrEqual(outer.bottom)
      expect(inner.top, pageSize).toBeGreaterThan(outer.top + outer.height * 0.8)
      await screen.getByRole('button', { name: 'Próxima página' }).click()
      await expect.element(screen.getByRole('img', { name: /^Página 2 de 2/ })).toHaveTextContent('2')
      await screen.unmount()
    }
  })

  it('desligado, não há número', async () => {
    const screen = await render(preview({ numbers: false }))
    await expect.element(screen.getByRole('img', { name: /^Página 1 de 2: 1 imagem, A4, retrato$/ })).toBeVisible()
    expect(document.querySelector('[data-page-number]')).toBeNull()
  })
})
