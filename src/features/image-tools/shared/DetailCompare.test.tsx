import { afterEach, describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { DetailCompare } from './DetailCompare'
import type { DetailRecipe } from './useDetail'

// Worker real, no Chromium: o detalhe mostrado é o que o arquivo terá.

const urls: string[] = []
afterEach(() => {
  for (const url of urls.splice(0)) URL.revokeObjectURL(url)
})

/** Metade esquerda vermelha, direita azul; em cima, uma faixa verde. */
async function photo(width: number, height: number, name = 'foto.png') {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  context.fillStyle = '#ff0000'
  context.fillRect(0, 0, width / 2, height)
  context.fillStyle = '#0000ff'
  context.fillRect(width / 2, 0, width / 2, height)
  context.fillStyle = '#00ff00'
  context.fillRect(0, 0, width, height * 0.1)
  const file = new File([await canvas.convertToBlob({ type: 'image/png' })], name)
  const url = URL.createObjectURL(file)
  urls.push(url)
  return { file, url, size: { width, height } }
}

const SHARPEN: DetailRecipe = { improve: { denoise: 0, factor: 1, crisp: 0, sharpen: 0.1, radius: 1 } }

const colorIn = (element: Element, x: number, y: number) => {
  const canvas = element as HTMLCanvasElement
  return Array.from(canvas.getContext('2d')?.getImageData(x, y, 1, 1).data.subarray(0, 3) ?? [])
}

async function shown(recipe: DetailRecipe = SHARPEN, size: [number, number] = [2000, 1500]) {
  const { file, url, size: dimensions } = await photo(...size)
  const screen = await render(
    <div style={{ width: 600 }}>
      <DetailCompare photo="a" name="foto.png" file={file} previewUrl={url} size={dimensions} recipe={recipe} summary={({ detail }) => <p>{`Tamanho: ${detail?.size ?? 'nenhum'}`}</p>} />
    </div>,
  )
  const after = screen.getByRole('img', { name: 'Depois: detalhe de foto.png' })
  const before = screen.getByRole('img', { name: 'Antes: detalhe de foto.png' })
  await expect.element(after).toBeVisible()
  await expect.poll(() => (after.element() as HTMLCanvasElement).width).toBeGreaterThan(100)
  return { screen, after, before }
}

describe('DetailCompare', () => {
  it('mostra o meio da foto, antes e depois, um pixel por ponto da tela', async () => {
    const { before, after } = await shown()
    for (const tile of [before, after]) {
      const canvas = tile.element() as HTMLCanvasElement
      // No meio da foto está a emenda: vermelho de um lado, azul do outro.
      expect(colorIn(canvas, 2, 50)).toEqual([255, 0, 0])
      expect(colorIn(canvas, canvas.width - 3, 50)).toEqual([0, 0, 255])
      expect(canvas.getBoundingClientRect().width).toBe(canvas.width)
    }
  })

  it('a marca anda com as setas, e o detalhe acompanha', async () => {
    const { screen, after } = await shown()
    const marker = screen.getByRole('button', { name: 'Parte mostrada: mova com as setas' })
    ;(marker.element() as HTMLElement).focus()
    for (let step = 0; step < 4; step += 1) await userEvent.keyboard('{ArrowRight}')
    await expect.poll(() => colorIn(after.element(), 2, 50)).toEqual([0, 0, 255])
    // Além da borda ela para: voltar já mexe. Cada seta anda meio pedaço, e o pedaço é mais baixo abaixo de 1024 px
    // (preso no alto, `--tile-h`): três passos saem da faixa verde (150 px) nas duas alturas.
    for (let step = 0; step < 30; step += 1) await userEvent.keyboard('{ArrowUp}')
    await expect.poll(() => colorIn(after.element(), 2, 2)).toEqual([0, 255, 0])
    for (let step = 0; step < 3; step += 1) await userEvent.keyboard('{ArrowDown}')
    await expect.poll(() => colorIn(after.element(), 2, 2)).toEqual([0, 0, 255])
  })

  it('tocar na foto leva o detalhe para lá', async () => {
    const { screen, after } = await shown()
    const map = screen.getByRole('img', { name: 'Pré-visualização de foto.png' })
    const box = map.element().getBoundingClientRect()
    await userEvent.click(map, { position: { x: box.width * 0.1, y: box.height * 0.8 } })
    await expect.poll(() => colorIn(after.element(), (after.element() as HTMLCanvasElement).width - 3, 50)).toEqual([255, 0, 0])
  })

  it('foto que cabe inteira não tem marca para mover', async () => {
    const { file, url, size } = await photo(90, 60)
    const screen = await render(
      <div style={{ width: 600 }}>
        <DetailCompare photo="b" name="foto.png" file={file} previewUrl={url} size={size} recipe={SHARPEN} />
      </div>,
    )
    const after = screen.getByRole('img', { name: 'Depois: detalhe de foto.png' })
    await expect.poll(() => (after.query() as HTMLCanvasElement | null)?.width).toBe(90)
    expect(screen.getByRole('button', { name: /Parte mostrada/ }).elements()).toHaveLength(0)
  })

  it('mudar as opções refaz o detalhe e informa o tamanho do arquivo', async () => {
    const encode = (quality: number): DetailRecipe => ({ encode: { target: 'jpeg', quality, background: '#ffffff' } })
    const { file, url, size } = await photo(1200, 900)
    const view = (quality: number) => (
      <div style={{ width: 600 }}>
        <DetailCompare photo="c" name="foto.png" file={file} previewUrl={url} size={size} recipe={encode(quality)} summary={({ detail, stale }) => <p>{`Tamanho: ${stale ? '' : (detail?.size ?? '')}`}</p>} />
      </div>
    )
    const screen = await render(view(0.9))
    await expect.element(screen.getByText(/^Tamanho: \d+$/)).toBeVisible()
    const first = screen.getByText(/^Tamanho: \d+$/).element().textContent
    await screen.rerender(view(0.2))
    // Enquanto o novo não sai, o tamanho de antes não aparece como se fosse o de agora.
    expect(screen.getByText(/^Tamanho:/).element().textContent).toBe('Tamanho: ')
    await expect.element(screen.getByRole('group', { name: 'Antes e depois em tamanho real' })).toHaveAttribute('aria-busy', 'false')
    expect(screen.getByText(/^Tamanho: \d+$/).element().textContent).not.toBe(first)
  })

  it('foto que não abre diz o motivo, sem quebrar a tela', async () => {
    const { url, size } = await photo(400, 300)
    const broken = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])], 'ruim.png')
    const screen = await render(
      <div style={{ width: 600 }}>
        <DetailCompare photo="d" name="ruim.png" file={broken} previewUrl={url} size={size} recipe={SHARPEN} />
      </div>,
    )
    await expect.element(screen.getByText(/Não foi possível ler a imagem/)).toBeVisible()
  })
})
