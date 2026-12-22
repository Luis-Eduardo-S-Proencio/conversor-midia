import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { swipeOffset, swipeStep, type SwipeSides, type SwipeStep } from './page-swipe'

/** Até aqui (px) ainda pode ser um toque ou o começo de uma rolagem. */
const START_DISTANCE = 8
/** Duração e curva da chegada: --dur-2 e --ease-out. */
const LANDING = { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
/** Parado por mais que isto (ms) antes de soltar, o dedo já não tem velocidade. */
const REST_MS = 80

interface Gesture {
  pointerId: number
  x: number
  y: number
  width: number
  /** O quanto o dedo andou para o lado, desde que o gesto começou de fato. */
  offset: number
  speed: number
  lastX: number
  lastTime: number
  started: boolean
}

/**
 * Passar as páginas da prévia com o dedo, como numa galeria de fotos: a página acompanha o dedo e a vizinha entra ao
 * lado. Só no toque: com o mouse, há as setas. O elemento precisa de `touch-action: pan-y`, para o navegador continuar
 * rolando a tela para cima e para baixo a partir dele (aí o gesto chega aqui como cancelado).
 */
export function usePageSwipe(sides: SwipeSides, onTurn: (step: SwipeStep) => void) {
  /** O que anda: a página e as vizinhas. O movimento vai direto ao estilo, sem renderizar a cada quadro. */
  const track = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const landing = useRef<{ animation: Animation; finish: () => void } | null>(null)
  const [touching, setTouching] = useState(false)

  useEffect(() => () => landing.current?.animation.cancel(), [])

  function place(offset: number) {
    if (track.current) track.current.style.transform = offset === 0 ? '' : `translateX(${offset}px)`
  }

  /** A página termina o caminho (ou volta), e só então a troca vale. */
  function land(step: SwipeStep, from: number, width: number) {
    const finish = () => {
      landing.current?.animation.cancel()
      landing.current = null
      // Na mesma volta: a página nova já está no lugar quando o deslocamento sai, sem um quadro da antiga no meio.
      flushSync(() => {
        setTouching(false)
        if (step !== 0) onTurn(step)
      })
      place(0)
    }
    const to = -step * width
    if (!track.current || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish()
      return
    }
    place(to)
    const animation = track.current.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], LANDING)
    animation.onfinish = finish
    landing.current = { animation, finish }
  }

  function end(step: SwipeStep) {
    const state = gesture.current
    if (!state) return
    gesture.current = null
    land(step, swipeOffset(state.offset, sides), state.width)
  }

  function handlePointerDown(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'touch') return
    // O segundo dedo é uma pinça, não a troca de página.
    if (!event.isPrimary) {
      end(0)
      return
    }
    // Passando depressa várias seguidas, o toque novo não espera a página de antes terminar de entrar.
    landing.current?.finish()
    gesture.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, width: event.currentTarget.clientWidth, offset: 0, speed: 0, lastX: event.clientX, lastTime: event.timeStamp, started: false }
    // As vizinhas entram já no toque: até o dedo andar, as fotos delas estão prontas.
    setTouching(true)
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    const state = gesture.current
    if (!state || event.pointerId !== state.pointerId) return
    const [dx, dy] = [event.clientX - state.x, event.clientY - state.y]
    if (!state.started) {
      if (Math.hypot(dx, dy) < START_DISTANCE) return
      if (Math.abs(dx) <= Math.abs(dy)) {
        end(0)
        return
      }
      state.started = true
      // A página parte de onde está, sem o salto da distância que serviu para reconhecer o gesto.
      state.x = event.clientX
    }
    const elapsed = event.timeStamp - state.lastTime
    if (elapsed > 0) state.speed = 0.7 * ((event.clientX - state.lastX) / elapsed) + 0.3 * state.speed
    state.lastX = event.clientX
    state.lastTime = event.timeStamp
    state.offset = event.clientX - state.x
    place(swipeOffset(state.offset, sides))
  }

  function handlePointerUp(event: PointerEvent<HTMLElement>) {
    const state = gesture.current
    if (!state || event.pointerId !== state.pointerId) return
    const speed = event.timeStamp - state.lastTime > REST_MS ? 0 : state.speed
    end(state.started ? swipeStep({ offset: state.offset, speed, width: state.width }, sides) : 0)
  }

  function handlePointerCancel(event: PointerEvent<HTMLElement>) {
    if (event.pointerId === gesture.current?.pointerId) end(0)
  }

  return {
    track,
    /** Há um dedo na prévia (ou a página ainda está entrando): as vizinhas precisam estar desenhadas. */
    touching,
    handlers: { onPointerDown: handlePointerDown, onPointerMove: handlePointerMove, onPointerUp: handlePointerUp, onPointerCancel: handlePointerCancel },
  }
}
