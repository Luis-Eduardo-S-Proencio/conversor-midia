import { afterEach, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { RealSizeCompare } from './RealSizeCompare'

// A comparação do resultado: um pixel do arquivo por ponto da tela, com a original esticada do mesmo tamanho.

const urls: string[] = []
afterEach(() => {
  for (const url of urls.splice(0)) URL.revokeObjectURL(url)
})

async function picture(width: number, height: number, color: string) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('sem canvas')
  context.fillStyle = color
  context.fillRect(0, 0, width, height)
  const file = new File([await canvas.convertToBlob({ type: 'image/png' })], 'foto.png', { type: 'image/png' })
  const url = URL.createObjectURL(file)
  urls.push(url)
  return { file, url }
}

async function shown(result: [number, number], file?: File) {
  const [before, after] = [await picture(300, 200, '#a00'), await picture(...result, '#0a0')]
  const screen = await render(
    <div style={{ width: 600 }}>
      <RealSizeCompare file={file ?? before.file} previewUrl={before.url} resultUrl={after.url} name="foto.png" />
    </div>,
  )
  const images = { before: screen.getByRole('img', { name: 'Antes: foto.png' }), after: screen.getByRole('img', { name: 'Depois: foto.png' }) }
  await expect.element(images.after).toBeVisible()
  await expect.element(images.before).toBeVisible()
  return { screen, before, ...{ images } }
}

it('o resultado aparece em tamanho real, e a original, do mesmo tamanho e no mesmo lugar', async () => {
  const { images, before } = await shown([1200, 800])
  const [one, other] = [images.before.element().getBoundingClientRect(), images.after.element().getBoundingClientRect()]
  expect([other.width, other.height]).toEqual([1200, 800])
  expect([one.width, one.height, one.left, one.top]).toEqual([other.width, other.height, other.left, other.top])
  // A original de verdade, e não a prévia reduzida.
  expect((images.before.element() as HTMLImageElement).src).not.toBe(before.url)
})

it('a divisória muda quanto do antes aparece, e as setas levam a outra parte', async () => {
  const { screen, images } = await shown([1200, 800])
  const divider = screen.getByRole('slider', { name: 'Divisória entre antes e depois' })
  await divider.fill('80')
  await expect.poll(() => getComputedStyle(images.before.element().parentElement!).clipPath).toContain('20%')
  const start = images.after.element().getBoundingClientRect().left
  ;(screen.getByRole('button', { name: 'Parte mostrada: mova com as setas' }).element() as HTMLElement).focus()
  screen.getByRole('button', { name: 'Parte mostrada: mova com as setas' }).element().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  await expect.poll(() => images.after.element().getBoundingClientRect().left).toBeLessThan(start)
})

it('formato que o navegador não abre: a prévia fica no lugar do original', async () => {
  const { images, before } = await shown([1200, 800], new File(['não é imagem'], 'foto.heic', { type: 'image/heic' }))
  await expect.poll(() => (images.before.element() as HTMLImageElement).src).toBe(before.url)
})

it('imagem menor que o quadro fica no meio dele, sem ser esticada', async () => {
  const { screen, images } = await shown([300, 100])
  const frame = screen.getByRole('group', { name: 'Antes e depois em tamanho real' }).element().getBoundingClientRect()
  const image = images.after.element().getBoundingClientRect()
  expect([image.width, image.height]).toEqual([300, 100])
  expect(Math.abs(image.left + image.width / 2 - (frame.left + frame.width / 2))).toBeLessThanOrEqual(2)
})
