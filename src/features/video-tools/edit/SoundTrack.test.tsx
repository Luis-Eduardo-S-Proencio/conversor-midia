import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { MUSIC_DEFAULTS, type VideoMusic } from '../../../core/video/music'
import { SoundTrack } from './SoundTrack'
import { soundTrackLayout } from './sound-track'

const PIXELS_PER_SECOND = 40

const music = (id: number, start: number, end: number): VideoMusic => ({ id, file: new Blob(['x']), name: `audio-${id}.mp3`, duration: 60, ...MUSIC_DEFAULTS, replace: true, start, end })

async function setup({ selectedId, dragClick = () => false, list = [music(1, 1, 4), music(2, 3, 6)] }: { selectedId?: number; dragClick?: () => boolean; list?: VideoMusic[] } = {}) {
  const onSelect = vi.fn()
  const onEdge = vi.fn()
  const screen = await render(
    <div style={{ position: 'relative', width: 800, height: 200 }}>
      <SoundTrack
        layout={soundTrackLayout(true, [{ start: 0, end: 0.5 }], list, 10)}
        top={0}
        pad={100}
        pixelsPerSecond={PIXELS_PER_SECOND}
        total={10}
        selectedId={selectedId}
        onSelect={onSelect}
        onEdge={onEdge}
        dragClick={dragClick}
        disabled={false}
      />
    </div>,
  )
  return { screen, onSelect, onEdge }
}

function send(target: Element, type: 'pointerdown' | 'pointermove' | 'pointerup', x: number) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: 0, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }))
}

describe('SoundTrack', () => {
  it('cada áudio é um bloco, no tempo dele, e tocar nele o seleciona', async () => {
    const { screen, onSelect } = await setup()
    const block = screen.getByRole('button', { name: 'audio-1.mp3, áudio de 0:01,00 a 0:04,00 do vídeo editado' })
    await expect.element(block).toHaveAttribute('aria-pressed', 'false')
    const box = block.element().getBoundingClientRect()
    const other = screen.getByRole('button', { name: /^audio-2\.mp3/ }).element().getBoundingClientRect()
    expect(box.width).toBeCloseTo(3 * PIXELS_PER_SECOND, 0)
    // Os dois se sobrepõem (de 3 a 4 s): o segundo fica na linha de baixo.
    expect(other.top).toBeGreaterThan(box.top)
    await block.click()
    expect(onSelect).toHaveBeenCalledWith(1)
  })

  it('a faixa "Áudio do vídeo" resume o que acontece com ele', async () => {
    const { screen } = await setup()
    await expect.element(screen.getByRole('img', { name: 'Áudio do vídeo: silenciado em 1 trecho e substituído em 1 trecho' })).toBeVisible()
  })

  it('o clique que fecha um arraste da barra não seleciona o bloco', async () => {
    const { screen, onSelect } = await setup({ dragClick: () => true })
    await screen.getByRole('button', { name: /^audio-1\.mp3/ }).click()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('o bloco selecionado tem alças nas pontas: setas e arraste mudam o início e o fim', async () => {
    const { screen, onEdge } = await setup({ selectedId: 1 })
    await expect.element(screen.getByRole('button', { name: /^audio-1\.mp3/ })).toHaveAttribute('aria-pressed', 'true')
    const start = screen.getByRole('slider', { name: 'Início do áudio' })
    const end = screen.getByRole('slider', { name: 'Fim do áudio' })
    await expect.element(start).toHaveAttribute('aria-valuetext', '0:01,00 do vídeo editado')
    // Alvo de toque de 44 px de altura.
    expect(end.element().getBoundingClientRect().height).toBe(44)

    end.element().focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onEdge).toHaveBeenLastCalledWith(1, 'end', expect.closeTo(4.1, 5))
    await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}')
    expect(onEdge).toHaveBeenLastCalledWith(1, 'end', expect.closeTo(3, 5))

    // Arrastar 40 px para a esquerda leva o início 1 s para trás.
    const handle = start.element()
    send(handle, 'pointerdown', 300)
    send(handle, 'pointermove', 280)
    send(handle, 'pointerup', 260)
    expect(onEdge).toHaveBeenLastCalledWith(1, 'start', expect.closeTo(0, 5))
    // Não passa do começo do vídeo.
    send(handle, 'pointerdown', 300)
    send(handle, 'pointerup', 100)
    expect(onEdge).toHaveBeenLastCalledWith(1, 'start', 0)
  })

  it('sem nada a mostrar, não desenha nada', async () => {
    const screen = await render(
      <SoundTrack layout={soundTrackLayout(true, [], [], 10)} top={0} pad={0} pixelsPerSecond={10} total={10} onSelect={() => {}} onEdge={() => {}} dragClick={() => false} disabled={false} />,
    )
    expect(screen.container.textContent).toBe('')
  })
})
