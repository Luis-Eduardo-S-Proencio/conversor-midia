import { describe, expect, it } from 'vitest'
import { NEUTRAL_EDIT, framePlan, type TextElement } from '../core/image/photo-edit'
import { elementBox } from '../core/image/photo-elements'
import { PHOTO_TEXT_STYLES, withStyle } from '../core/image/text-styles'
import { TEXT_FONTS } from '../core/video/text'
import { ensureTextFont } from '../features/shared/text-fonts'
import '../features/image-tools/edit/useWatermarkArt' // mede os textos na página
import { runImageTool } from './image-tools-client'
import { paintElements } from './photo/paint'
import { hasBold } from './text-font-files'

const SIZE = { width: 600, height: 300 }
const text = (changes: Partial<TextElement> = {}): TextElement => ({ id: 't', kind: 'text', text: 'Praia', x: 0.5, y: 0.5, size: 0.25, color: '#ffffff', font: 'inter', bold: true, align: 'center', outline: null, background: null, rotation: 0, opacity: 1, ...changes })

function canvas() {
  const context = new OffscreenCanvas(SIZE.width, SIZE.height).getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('canvas indisponível')
  context.fillStyle = '#203040'
  context.fillRect(0, 0, SIZE.width, SIZE.height)
  return context
}
const dataOf = (context: OffscreenCanvasRenderingContext2D) => context.getImageData(0, 0, SIZE.width, SIZE.height).data

/** O arquivo de verdade, pelo Worker. */
async function saved(element: TextElement): Promise<Uint8ClampedArray> {
  const file = await canvas().canvas.convertToBlob({ type: 'image/png' })
  const { blob } = await runImageTool('exportPhoto', { file, edit: { ...NEUTRAL_EDIT, elements: [element] }, format: 'png', quality: 0.92 })
  const context = canvas()
  context.drawImage(await createImageBitmap(blob), 0, 0)
  return dataOf(context)
}

/** O mesmo texto, desenhado como na tela. */
async function shown(element: TextElement): Promise<Uint8ClampedArray> {
  await ensureTextFont({ font: element.font, bold: element.bold, italic: element.italic })
  const context = canvas()
  paintElements(context, framePlan(SIZE, NEUTRAL_EDIT), [element])
  return dataOf(context)
}

const differing = (a: Uint8ClampedArray, b: Uint8ClampedArray, gap = 16) => {
  let count = 0
  for (let index = 0; index < a.length; index += 4) if ([0, 1, 2].some((channel) => Math.abs((a[index + channel] ?? 0) - (b[index + channel] ?? 0)) > gap)) count += 1
  return count / (a.length / 4)
}
/** Quanto do quadro o texto pinta. */
const ink = (data: Uint8ClampedArray) => differing(data, dataOf(canvas()), 40)

/** Os limites do que foi pintado. */
function painted(data: Uint8ClampedArray) {
  const base = dataOf(canvas())
  let [left, right, top, bottom] = [SIZE.width, 0, SIZE.height, 0]
  for (let index = 0; index < data.length; index += 4) {
    if ([0, 1, 2].every((channel) => Math.abs((data[index + channel] ?? 0) - (base[index + channel] ?? 0)) <= 40)) continue
    const [x, y] = [(index / 4) % SIZE.width, Math.floor(index / 4 / SIZE.width)]
    ;[left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)]
  }
  return { left, right, top, bottom }
}

describe('texto da foto', () => {
  it('cada estilo pronto sai no arquivo como aparece na tela', async () => {
    for (const style of PHOTO_TEXT_STYLES) {
      const element = withStyle(text({ rotation: 12 }), style)
      const [file, screen] = [await saved(element), await shown(element)]
      expect(ink(file), style.name).toBeGreaterThan(0.01)
      expect(differing(file, screen), style.name).toBeLessThan(0.002)
    }
  }, 60_000)

  it('o negrito e o itálico mudam o desenho de todas as letras', async () => {
    for (const { id, name } of TEXT_FONTS) {
      const regular = await shown(text({ font: id, bold: false }))
      const bold = await shown(text({ font: id }))
      expect(differing(regular, bold), `${name}: negrito`).toBeGreaterThan(0.002)
      expect(differing(regular, await shown(text({ font: id, bold: false, italic: true }))), `${name}: itálico`).toBeGreaterThan(0.002)
    }
    expect(TEXT_FONTS.filter(({ id }) => hasBold(id)).length).toBe(13)
  }, 60_000)

  it('as 24 letras são diferentes entre si (nenhuma caiu na reserva do sistema)', async () => {
    const drawings = []
    for (const { id, name } of TEXT_FONTS) drawings.push({ name, data: await shown(text({ font: id, bold: false, text: 'Rag' })) })
    for (const [index, one] of drawings.entries()) for (const other of drawings.slice(index + 1)) expect(differing(one.data, other.data), `${one.name} e ${other.name}`).toBeGreaterThan(0.002)
  }, 60_000)

  it('sublinhado e tachado, a segunda cor à direita e o vazado sem miolo', async () => {
    const plain = ink(await shown(text()))
    expect(ink(await shown(text({ underline: true })))).toBeGreaterThan(plain)
    expect(ink(await shown(text({ strike: true })))).toBeGreaterThan(plain)
    const data = await shown(text({ text: 'MMMMM', color: '#ff0000', gradient: '#0000ff' }))
    const { left, right } = painted(data)
    const across = (from: number, to: number, channel: number) => {
      let most = 0
      for (let x = from; x < to; x += 1) most = Math.max(most, data[(150 * SIZE.width + x) * 4 + channel] ?? 0)
      return most
    }
    expect(across(left, left + 20, 0)).toBeGreaterThan(200)
    expect(across(right - 20, right, 2)).toBeGreaterThan(200)
    expect(ink(await shown(text({ hollow: true, outline: '#ffffff', outlineWidth: 0.04 })))).toBeLessThan(plain)
  })

  it('meio transparente, o contorno não aparece por dentro da letra', async () => {
    const data = await shown(text({ text: 'I', size: 0.8, color: '#ffffff', outline: '#000000', opacity: 0.5 }))
    const at = (150 * SIZE.width + 300) * 4
    // Metade branco, metade fundo (#203040).
    expect(Math.abs((data[at] ?? 0) - 143)).toBeLessThan(4)
    expect(Math.abs((data[at + 2] ?? 0) - 159)).toBeLessThan(4)
  })

  it('a caixa de pegar envolve as 24 letras, com acento, cauda e contorno', async () => {
    const plan = framePlan(SIZE, NEUTRAL_EDIT)
    const out: string[] = []
    for (const { id, name } of TEXT_FONTS) {
      for (const changes of [{}, { outline: '#ff0000', outlineWidth: 0.2 }, { italic: true }, { rotation: 0, text: 'Ágil\nÇpj' }] as Array<Partial<TextElement>>) {
        const element = text({ font: id, text: 'Ágjy', size: 0.12, ...changes })
        const { left, right, top, bottom } = painted(await shown(element))
        const box = elementBox(plan, element)
        const over = Math.max(box.x - box.width / 2 - left, right - (box.x + box.width / 2), box.y - box.height / 2 - top, bottom - (box.y + box.height / 2))
        if (over > 0.5) out.push(`${name} ${JSON.stringify(changes)}: ${over.toFixed(1)} px`)
      }
    }
    expect(out).toEqual([])
  }, 60_000)

  it('a caixa de pegar envolve o texto curvo e o espaçado', async () => {
    const plan = framePlan(SIZE, NEUTRAL_EDIT)
    for (const changes of [{}, { spacing: 0.3 }, { curve: 0.4 }, { curve: -0.4 }, { text: 'Bom\ndia' }] as Array<Partial<TextElement>>) {
      const element = text({ size: 0.15, ...changes })
      const { left, right, top, bottom } = painted(await shown(element))
      const box = elementBox(plan, element)
      const slack = 4
      expect(left, JSON.stringify(changes)).toBeGreaterThan(box.x - box.width / 2 - slack)
      expect(right).toBeLessThan(box.x + box.width / 2 + slack)
      expect(top).toBeGreaterThan(box.y - box.height / 2 - slack)
      expect(bottom).toBeLessThan(box.y + box.height / 2 + slack)
    }
  })
})
