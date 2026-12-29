import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import type { TrimRange } from '../../../core/video/trim'
import { Overview } from './Overview'
import { RangeFilm } from './RangeFilm'

// Um vídeo de 10 minutos: não há um assim entre os de teste, e é nele que o filme mostra só uma parte (30 s).
const DURATION = 600

function LongVideo() {
  const [range, setRange] = useState<TrimRange>({ start: 100, end: 105 })
  const shared = { range, duration: DURATION, onChange: setRange, onHold: () => {}, disabled: false }
  return (
    <div style={{ width: 640 }}>
      <RangeFilm {...shared} held={false} playhead={null} className="h-16" />
      <Overview {...shared} />
    </div>
  )
}

const boxOf = (element: Element | null) => {
  if (!element) throw new Error('não encontrado')
  return element.getBoundingClientRect()
}

function press(element: Element, x: number) {
  const { left, top, width, height } = boxOf(element)
  const at = { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: left + width * x, clientY: top + height / 2 }
  element.dispatchEvent(new PointerEvent('pointerdown', at))
  element.dispatchEvent(new PointerEvent('pointerup', at))
}

describe('filme de um vídeo longo', () => {
  it('o trecho de 5 s aparece com largura de pegar, no meio do que o filme mostra', async () => {
    const screen = await render(<LongVideo />)
    const grip = boxOf(screen.container.querySelector('[data-grip="move"]'))
    expect(grip.width).toBeCloseTo((600 * 5) / 30, 0) // 640 px menos as sobras das alças; 30 s à vista
    expect(grip.left + grip.width / 2 - boxOf(screen.container.querySelector('[data-grip="move"]')?.parentElement ?? null).left).toBeCloseTo(300, 0)
  })

  it('a linha do vídeo inteiro leva o trecho a outro ponto, e o filme vai junto', async () => {
    const screen = await render(<LongVideo />)
    const overview = screen.container.querySelector('[data-overview]')
    if (!overview) throw new Error('sem a linha do vídeo inteiro')
    // O ponteiro simulado não pode ser capturado: o navegador só captura um que exista de verdade.
    overview.setPointerCapture = () => {}
    press(overview, 0.75)
    const start = screen.getByRole('slider', { name: 'Início do trecho' })
    await expect.element(start).toHaveAttribute('aria-valuenow', '447.5')
    await expect.element(start).toBeInViewport()
    await expect.element(screen.getByRole('slider', { name: 'Fim do trecho' })).toHaveAttribute('aria-valuetext', '7:32,50')
  })

  it('teclado: setas, Page Down e as pontas do vídeo, sem passar da duração máxima', async () => {
    const screen = await render(<LongVideo />)
    const end = screen.getByRole('slider', { name: 'Fim do trecho' })
    const key = (name: string, shiftKey = false) => end.element().dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true }))
    key('ArrowRight')
    await expect.element(end).toHaveAttribute('aria-valuenow', '105.1')
    key('ArrowRight', true)
    await expect.element(end).toHaveAttribute('aria-valuenow', '106.1')
    key('End')
    await expect.element(end).toHaveAttribute('aria-valuenow', '115')
  })
})
