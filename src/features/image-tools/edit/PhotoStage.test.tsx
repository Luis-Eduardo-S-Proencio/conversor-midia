import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { NEUTRAL_EDIT, NO_WATERMARK, framePlan, type FramePlan, type PhotoElement, type ShapeElement, type TextElement } from '../../../core/image/photo-edit'
import { elementBox, lineEnd, moveElementTo, newLine, newShape } from '../../../core/image/photo-elements'
import { PhotoStage } from './PhotoStage'

// A foto de 400 × 200 num espaço do mesmo tamanho: um pixel do arquivo é um pixel da tela.
const PLAN = framePlan({ width: 400, height: 200 }, NEUTRAL_EDIT)

async function blankBitmap(): Promise<ImageBitmap> {
  const canvas = new OffscreenCanvas(400, 200)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  context.fillStyle = '#808080'
  context.fillRect(0, 0, 400, 200)
  return createImageBitmap(canvas)
}

/** O palco com o estado do editor: cada mudança vale na hora, como no Editar imagem. */
function Harness({ bitmap, start, log, plan = PLAN, writingId = null }: { bitmap: ImageBitmap; start: PhotoElement[]; log: PhotoElement[]; plan?: FramePlan; writingId?: string | null }) {
  const [elements, setElements] = useState(start)
  const [selectedId, setSelectedId] = useState<string | null>(start[0]?.id ?? null)
  const update = (next: PhotoElement) => {
    log.push(next)
    setElements((list) => list.map((item) => (item.id === next.id ? next : item)))
  }
  return (
    <div style={{ position: 'relative', width: 400, height: 200 }}>
      <PhotoStage
        bitmap={bitmap}
        error=""
        label="Prévia: alvo.png"
        plan={plan}
        mode="select"
        layer={{ elements, watermark: NO_WATERMARK, art: { logo: null, proportion: null, fonts: 0 } }}
        elements={elements}
        regions={[]}
        selectedId={selectedId}
        selectedIds={selectedId === null ? [] : [selectedId]}
        picking={false}
        pen={{ color: '#ff0000', thickness: 0.01, opacity: 1 }}
        onSelect={setSelectedId}
        onToggle={() => {}}
        onElement={update}
        onElements={(list) => list.forEach(update)}
        onWatermark={() => {}}
        onRegion={() => {}}
        onAddRegion={() => {}}
        onAddStroke={() => {}}
        onGestureEnd={() => {}}
        renderCrop={(picture) => picture}
        writingId={writingId}
      />
    </div>
  )
}

const stage = () => document.querySelector<HTMLElement>('[role="group"][aria-label="Foto editada"]') as HTMLElement
const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

/** Um ponto do arquivo na tela. */
function screenPoint(x: number, y: number, plan = PLAN): { x: number; y: number } {
  const box = stage().getBoundingClientRect()
  return { x: box.left + (x / plan.output.width) * box.width, y: box.top + (y / plan.output.height) * box.height }
}

function send(target: Element, type: 'pointerdown' | 'pointermove' | 'pointerup', at: { x: number; y: number }, pointerId = 1, pointerType = 'mouse') {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId, pointerType, isPrimary: pointerId === 1, clientX: at.x, clientY: at.y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }),
  )
}

/** Aperta no que estiver no ponto, anda em passos e solta. Os movimentos vão à foto, que prende o ponteiro. */
async function drag(from: { x: number; y: number }, by: { x: number; y: number }, steps = 6) {
  const target = document.elementFromPoint(from.x, from.y)
  if (!target) throw new Error('nada no ponto')
  send(target, 'pointerdown', from)
  for (let step = 1; step <= steps; step += 1) {
    send(stage(), 'pointermove', { x: from.x + (by.x * step) / steps, y: from.y + (by.y * step) / steps })
    await frame()
  }
  send(stage(), 'pointerup', { x: from.x + by.x, y: from.y + by.y })
  await frame()
}

describe('PhotoStage: escrever no texto', () => {
  it('uma moldura só, em volta do texto reto, mesmo quando ele é curvo', async () => {
    const text: TextElement = { id: 'texto', kind: 'text', text: 'Praia', x: 0.5, y: 0.5, size: 0.2, color: '#ffffff', font: 'inter', bold: true, align: 'center', outline: null, background: null, rotation: 0, opacity: 1, curve: 0.6 }
    const screen = await render(<Harness bitmap={await blankBitmap()} start={[text]} log={[]} writingId="texto" />)
    const field = screen.getByRole('textbox', { name: 'Texto' })
    await expect.element(field).toHaveFocus()
    expect(getComputedStyle(field.element()).outlineStyle).toBe('none')
    const frameOf = document.querySelector('[role="button"][aria-pressed="true"]') as HTMLElement
    expect(getComputedStyle(frameOf).outlineWidth).toBe('2px')
    const straight = elementBox(PLAN, { ...text, curve: 0 })
    expect(frameOf.getBoundingClientRect().height).toBeCloseTo(straight.height, 0)
  })
})

describe('PhotoStage: a alça pega fora do centro não faz o elemento pular', () => {
  it('a ponta da seta anda o que o ponteiro andou', async () => {
    const log: PhotoElement[] = []
    const arrow = newLine(PLAN, 'seta', 'arrow', '#ff0000')
    await render(<Harness bitmap={await blankBitmap()} start={[arrow]} log={log} />)
    // A ponta fica em (280, 80): pega 10 px abaixo e à direita dela e anda 30 px para a direita.
    await drag(screenPoint(290, 90), { x: 30, y: 0 })
    const tip = lineEnd(PLAN, log.at(-1) as Extract<PhotoElement, { kind: 'arrow' }>, 2)
    expect(tip.x).toBeCloseTo(310, 0)
    expect(tip.y).toBeCloseTo(80, 0)
  })

  it('o canto da forma anda o que o ponteiro andou', async () => {
    const log: PhotoElement[] = []
    const shape = newShape(PLAN, 'forma', 'rect', '#ff0000')
    await render(<Harness bitmap={await blankBitmap()} start={[shape]} log={log} />)
    // 80 × 56 no meio: o canto de baixo à direita em (240, 128). Pega 8 px para dentro e anda 10 px para fora.
    await drag(screenPoint(232, 120), { x: 10, y: 10 })
    const box = elementBox(PLAN, log.at(-1) as ShapeElement)
    expect(box.width).toBeCloseTo(90, 0)
    expect(box.height).toBeCloseTo(66, 0)
  })

  it('a alça de girar pega 10 px ao lado e anda 2 px: quase nada gira', async () => {
    const log: PhotoElement[] = []
    const shape = newShape(PLAN, 'forma', 'rect', '#ff0000')
    await render(<Harness bitmap={await blankBitmap()} start={[shape]} log={log} />)
    // A alça fica 24 px acima da borda de cima (y = 72), no meio: centro em (200, 48).
    // Anda 6 px (passa do tremido) e volta para 2 px de onde pegou. Antes, o ângulo era o do ponto (13°); agora, só
    // os 2° que o ponteiro girou, e o 0° gruda.
    const grab = screenPoint(210, 48)
    const handle = document.elementFromPoint(grab.x, grab.y)
    if (!handle) throw new Error('nada no ponto')
    send(handle, 'pointerdown', grab)
    send(stage(), 'pointermove', { x: grab.x + 6, y: grab.y })
    await frame()
    send(stage(), 'pointermove', { x: grab.x + 2, y: grab.y })
    await frame()
    send(stage(), 'pointerup', { x: grab.x + 2, y: grab.y })
    await frame()
    expect((log.at(-1) as ShapeElement).rotation).toBe(0)
  })
})

describe('PhotoStage: com zoom, a camada dos elementos é só a parte à mostra', () => {
  it('foto grande a 400%: a camada não passa de pouco mais que a área, e o elemento aparece no lugar dele', async () => {
    // A camada inteira, a 400% de uma foto de 4000 × 3000, teria 192 milhões de pixels (limitada a 16,7 milhões, e
    // borrada): redesenhar isso a cada quadro do arraste não cabe num celular.
    const plan = framePlan({ width: 4000, height: 3000 }, NEUTRAL_EDIT)
    const shape = moveElementTo(plan, { ...newShape(plan, 'forma', 'rect', '#ff0000'), filled: true, width: 0.02, height: 0.02 }, { x: 3000, y: 2200 })
    const screen = await render(<Harness bitmap={await blankBitmap()} start={[shape]} log={[]} plan={plan} />)
    const zoomIn = screen.getByRole('button', { name: 'Aumentar zoom' })
    while (!(zoomIn.element() as HTMLButtonElement).disabled) {
      await zoomIn.click()
      await frame()
    }
    await expect.element(screen.getByRole('button', { name: 'Zoom de 400%. Ajustar à tela' })).toBeInTheDocument()
    // Rola até o elemento ficar no meio da área.
    const area = stage().closest('.overflow-auto') as HTMLElement
    const center = { x: (3000 / 4000) * stage().offsetWidth, y: (2200 / 3000) * stage().offsetHeight }
    area.scrollLeft = stage().offsetLeft + center.x - area.clientWidth / 2
    area.scrollTop = stage().offsetTop + center.y - area.clientHeight / 2
    await frame()
    await frame()
    const layer = stage().querySelector('canvas[aria-hidden="true"]') as HTMLCanvasElement
    expect(layer.width * layer.height).toBeLessThan(area.clientWidth * area.clientHeight * devicePixelRatio ** 2 * 2)
    const on = layer.getBoundingClientRect()
    const target = screenPoint(3000, 2200, plan)
    const pixel = layer.getContext('2d')?.getImageData(Math.round(((target.x - on.left) / on.width) * layer.width), Math.round(((target.y - on.top) / on.height) * layer.height), 1, 1).data
    expect([...(pixel ?? [])]).toEqual([255, 0, 0, 255])

    // Rolar um pouco fica dentro da folga: a camada não é refeita.
    const before = [layer.style.left, layer.style.top, layer.width, layer.height].join()
    area.scrollLeft += 8
    area.dispatchEvent(new Event('scroll'))
    await frame()
    expect([layer.style.left, layer.style.top, layer.width, layer.height].join()).toBe(before)
    // Rolar uma área inteira sai dela: a camada vai junto e cobre de novo o que está à mostra.
    area.scrollLeft += area.clientWidth
    area.dispatchEvent(new Event('scroll'))
    await frame()
    const moved = layer.getBoundingClientRect()
    const shown = area.getBoundingClientRect()
    expect(moved.left).toBeLessThanOrEqual(shown.left + area.clientLeft)
    expect(moved.right).toBeGreaterThanOrEqual(shown.left + area.clientLeft + area.clientWidth)
  })
})

describe('PhotoStage: um gesto é de um ponteiro só', () => {
  it('outro ponteiro (a palma com a caneta, o mouse com o toque) não move o elemento nem desfaz a escolha', async () => {
    const log: PhotoElement[] = []
    const shape = newShape(PLAN, 'forma', 'rect', '#ff0000')
    const screen = await render(<Harness bitmap={await blankBitmap()} start={[shape]} log={log} />)
    const start = screenPoint(200, 100)
    const target = document.elementFromPoint(start.x, start.y)
    if (!target) throw new Error('nada no ponto')
    send(target, 'pointerdown', start)
    send(stage(), 'pointermove', { x: start.x + 20, y: start.y })
    await frame()
    const far = screenPoint(30, 30)
    send(stage(), 'pointerdown', far, 2, 'pen')
    for (let step = 1; step <= 3; step += 1) {
      send(stage(), 'pointermove', { x: far.x + step * 10, y: far.y }, 2, 'pen')
      await frame()
    }
    send(stage(), 'pointerup', far, 2, 'pen')
    expect(elementBox(PLAN, log.at(-1) as ShapeElement).x).toBeCloseTo(220, 0)
    await expect.element(screen.getByRole('button', { name: 'Retângulo' })).toHaveAttribute('aria-pressed', 'true')
    // O primeiro continua levando o elemento.
    send(stage(), 'pointermove', { x: start.x + 50, y: start.y })
    await frame()
    send(stage(), 'pointerup', { x: start.x + 50, y: start.y })
    await frame()
    expect(elementBox(PLAN, log.at(-1) as ShapeElement).x).toBeCloseTo(250, 0)
  })

  it('outro ponteiro em cima de outro elemento (mesmo travado) também não muda a escolha', async () => {
    const log: PhotoElement[] = []
    const shape = newShape(PLAN, 'forma', 'rect', '#ff0000')
    const locked = { ...moveElementTo(PLAN, newShape(PLAN, 'travada', 'ellipse', '#0000ff'), { x: 60, y: 50 }), locked: true }
    const screen = await render(<Harness bitmap={await blankBitmap()} start={[shape, locked]} log={log} />)
    const start = screenPoint(200, 100)
    const target = document.elementFromPoint(start.x, start.y)
    if (!target) throw new Error('nada no ponto')
    send(target, 'pointerdown', start)
    send(stage(), 'pointermove', { x: start.x + 20, y: start.y })
    await frame()
    const other = screenPoint(60, 50)
    const below = document.elementFromPoint(other.x, other.y)
    if (!below) throw new Error('nada no ponto')
    send(below, 'pointerdown', other, 2, 'pen')
    send(below, 'pointerup', other, 2, 'pen')
    await frame()
    await expect.element(screen.getByRole('button', { name: 'Retângulo' })).toHaveAttribute('aria-pressed', 'true')
    await expect.element(screen.getByRole('button', { name: /travado/ })).toHaveAttribute('aria-pressed', 'false')
    send(stage(), 'pointerup', { x: start.x + 20, y: start.y })
    await frame()
  })
})
