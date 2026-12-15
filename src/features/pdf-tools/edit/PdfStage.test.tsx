import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { lineBetween, lineEnds, type PageElement } from '../../../core/pdf/edit'
import { PdfStage } from './PdfStage'

// A página (595 × 842 pt) num espaço do mesmo tamanho: um ponto da página é um pixel da tela.
const PAGE = { width: 595, height: 842 }

type Line = Extract<PageElement, { kind: 'line' | 'arrow' }>

const arrow = (from: readonly [number, number], to: readonly [number, number]): Line => ({ id: 'seta', kind: 'arrow' as const, ...lineBetween(from, to), stroke: '#d62466', line: 2 })
const rect: PageElement = { id: 'retangulo', kind: 'rect', x: 100, y: 100, width: 120, height: 80, stroke: '#000000', fill: null, line: 2 }

/** O palco com o estado do editor: cada mudança vale na hora, como no Editar PDF. */
function Harness({ start, log }: { start: PageElement[]; log: PageElement[] }) {
  const [elements, setElements] = useState(start)
  const [selectedId, setSelectedId] = useState<string | null>(start[0]?.id ?? null)
  return (
    <div style={{ width: PAGE.width, height: PAGE.height }}>
      <PdfStage
        label="Página 1"
        size={PAGE}
        base={PAGE}
        rotation={0}
        imageUrl={undefined}
        blank
        broken={false}
        elements={elements}
        imageUrls={new Map()}
        mode="select"
        selectedId={selectedId}
        pen={{ color: '#000000', line: 2 }}
        onSelect={setSelectedId}
        onElement={(next) => {
          log.push(next)
          setElements((list) => list.map((item) => (item.id === next.id ? next : item)))
        }}
        onAddInk={() => {}}
        onGestureEnd={() => {}}
      />
    </div>
  )
}

const surface = () => document.querySelector<HTMLElement>('[role="group"][aria-label="Página 1"]') as HTMLElement
const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

/** Um ponto da página na tela. */
function screenPoint([x, y]: readonly [number, number]): { x: number; y: number } {
  const box = surface().getBoundingClientRect()
  return { x: box.left + (x / PAGE.width) * box.width, y: box.top + (y / PAGE.height) * box.height }
}

function send(target: Element, type: 'pointerdown' | 'pointermove' | 'pointerup', at: { x: number; y: number }, pointerId = 1, pointerType = 'mouse') {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId, pointerType, isPrimary: pointerId === 1, clientX: at.x, clientY: at.y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }),
  )
}

/** Aperta no que estiver no ponto (como o dedo), anda em passos e solta. Os movimentos vão à página, que prende o ponteiro. */
async function drag(from: { x: number; y: number }, to: { x: number; y: number }, steps = 8) {
  const target = document.elementFromPoint(from.x, from.y)
  if (!target) throw new Error('nada no ponto')
  send(target, 'pointerdown', from)
  for (let step = 1; step <= steps; step += 1) {
    send(surface(), 'pointermove', { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps })
    await frame()
  }
  send(surface(), 'pointerup', to)
  await frame()
}

const near = (point: readonly [number, number], expected: readonly [number, number]) => {
  expect(point[0]).toBeCloseTo(expected[0], 0)
  expect(point[1]).toBeCloseTo(expected[1], 0)
}

describe('PdfStage: linha e seta pelas pontas', () => {
  it('a ponta da seta levada por cima da outra vira a seta de lado, sem travar', async () => {
    const log: PageElement[] = []
    await render(<Harness start={[arrow([200, 400], [380, 330])]} log={log} />)
    await drag(screenPoint([380, 330]), screenPoint([120, 460]))
    const last = log.at(-1) as Line
    const [tail, tip] = lineEnds(last)
    near(tail, [200, 400])
    near(tip, [120, 460])
  })

  it('a cauda também: levada para o outro lado da ponta, a seta fica com a ponta onde estava', async () => {
    const log: PageElement[] = []
    await render(<Harness start={[arrow([200, 400], [380, 330])]} log={log} />)
    await drag(screenPoint([200, 400]), screenPoint([450, 300]))
    const [tail, tip] = lineEnds(log.at(-1) as Line)
    near(tail, [450, 300])
    near(tip, [380, 330])
  })

  it('a ponta pega fora do centro anda o que o dedo andou, sem pular para baixo dele', async () => {
    const log: PageElement[] = []
    await render(<Harness start={[arrow([200, 400], [380, 330])]} log={log} />)
    const grab = screenPoint([388, 338])
    await drag(grab, { x: grab.x + 30, y: grab.y })
    near(lineEnds(log.at(-1) as Line)[1], [410, 330])
  })

  it('horizontal: a ponta anda sem a seta ganhar altura no primeiro toque', async () => {
    const log: PageElement[] = []
    await render(<Harness start={[arrow([200, 400], [380, 400])]} log={log} />)
    const tip = screenPoint([380, 400])
    await drag(tip, { x: tip.x + 40, y: tip.y })
    const [tail, end] = lineEnds(log.at(-1) as Line)
    near(tail, [200, 400])
    near(end, [420, 400])
  })

  it('o vazio da caixa de uma seta na diagonal não pega a seta: pega o que está embaixo', async () => {
    const under: PageElement = { ...rect, x: 190, y: 300, width: 40, height: 40 }
    await render(<Harness start={[under, arrow([200, 600], [500, 300])]} log={[]} />)
    // O canto de cima à esquerda da caixa da seta fica longe do traço, sobre o retângulo.
    const corner = screenPoint([210, 320])
    expect(document.elementFromPoint(corner.x, corner.y)?.closest('[role="button"]')?.getAttribute('aria-label')).toBe('Retângulo')
    const onLine = screenPoint([350, 450])
    expect(document.elementFromPoint(onLine.x, onLine.y)?.closest('[role="button"]')?.getAttribute('aria-label')).toBe('Seta')
  })

  it('a seta inteira anda pelo meio do traço', async () => {
    const log: PageElement[] = []
    await render(<Harness start={[arrow([200, 400], [380, 330])]} log={log} />)
    const middle = screenPoint([290, 365])
    await drag(middle, { x: middle.x + 50, y: middle.y + 20 })
    const [tail, tip] = lineEnds(log.at(-1) as Line)
    near(tail, [250, 420])
    near(tip, [430, 350])
  })
})

describe('PdfStage: um gesto é de um ponteiro só', () => {
  it('um segundo dedo na página não move o item do primeiro nem desfaz a escolha; soltá-lo não termina o gesto', async () => {
    const log: PageElement[] = []
    const screen = await render(<Harness start={[rect]} log={log} />)
    const item = screen.getByRole('button', { name: 'Retângulo' })
    const start = screenPoint([160, 140])
    const target = document.elementFromPoint(start.x, start.y)
    if (!target) throw new Error('nada no ponto')
    send(target, 'pointerdown', start, 1, 'touch')
    send(surface(), 'pointermove', { x: start.x + 20, y: start.y }, 1, 'touch')
    await frame()
    // O segundo dedo encosta longe e anda.
    const far = screenPoint([500, 800])
    send(surface(), 'pointerdown', far, 2, 'touch')
    for (let step = 1; step <= 3; step += 1) {
      send(surface(), 'pointermove', { x: far.x - step * 30, y: far.y }, 2, 'touch')
      await frame()
    }
    expect((log.at(-1) as PageElement).x).toBeCloseTo(120, 0)
    await expect.element(item).toHaveAttribute('aria-pressed', 'true')
    send(surface(), 'pointerup', far, 2, 'touch')
    // O primeiro continua levando o item.
    send(surface(), 'pointermove', { x: start.x + 50, y: start.y }, 1, 'touch')
    await frame()
    send(surface(), 'pointerup', { x: start.x + 50, y: start.y }, 1, 'touch')
    await frame()
    expect((log.at(-1) as PageElement).x).toBeCloseTo(150, 0)
  })

  it('arrastado para fora da página, o meio do item fica nela (senão não daria mais para pegar)', async () => {
    const log: PageElement[] = []
    await render(<Harness start={[rect]} log={log} />)
    await drag(screenPoint([160, 140]), screenPoint([-400, -300]))
    const last = log.at(-1) as PageElement
    expect(last.x + last.width / 2).toBeCloseTo(0, 0)
    expect(last.y + last.height / 2).toBeCloseTo(0, 0)
  })
})
