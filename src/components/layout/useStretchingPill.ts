import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useLocation } from 'react-router'

/** Bordas da pílula, em px, a partir do começo do trilho. */
interface Edges {
  left: number
  right: number
}

/** `--dur-4`: o máximo do site. */
const DURATION = 480
/** Parte do tempo em que a pílula se estica; no resto, ela solta a aba antiga. */
const STRETCH = 0.42
const STRETCH_EASE = 'cubic-bezier(0.4, 0, 0.3, 1)'
const RELEASE_EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

function edgesOf(element: Element, track: Element): Edges {
  const origin = track.getBoundingClientRect().left
  const { left, right } = element.getBoundingClientRect()
  return { left: left - origin, right: right - origin }
}

/**
 * A pílula da navegação do cabeçalho se estica até a aba nova e depois solta a antiga. São duas peças da largura do
 * trilho, uma dentro da outra: a de fora anda com a borda direita, e a de dentro, com a esquerda. Só o `transform` se
 * move, para continuar lisa enquanto a página nova é montada, e as pontas ficam sempre redondas. Fora do movimento,
 * a pílula é o fundo da própria aba, sem medida nenhuma; `data-moving` na cápsula troca uma pela outra. Um clique no meio
 * continua de onde ela está. Com "reduzir movimento", só troca.
 */
export function useStretchingPill(capsuleRef: RefObject<HTMLElement | null>, enabled: boolean): void {
  const { pathname } = useLocation()
  const current = useRef<Element | null>(null)
  const animations = useRef<Animation[]>([])

  useLayoutEffect(() => {
    const capsule = capsuleRef.current
    const track = capsule?.querySelector('[data-pill="track"]')
    const rightPiece = capsule?.querySelector('[data-pill="right"]')
    const leftPiece = capsule?.querySelector('[data-pill="left"]')
    if (!capsule || !track || !rightPiece || !leftPiece) return

    const previous = current.current
    const next = capsule.querySelector('[aria-current="page"]')
    if (next === previous) return
    current.current = next

    const moving = animations.current.length > 0
    const from = moving ? { left: edgesOf(leftPiece, track).left, right: edgesOf(rightPiece, track).right } : previous && edgesOf(previous, track)
    const stop = () => {
      for (const animation of animations.current) animation.cancel()
      animations.current = []
      delete capsule.dataset.moving
    }
    stop()

    const width = track.getBoundingClientRect().width
    // Largura zero: a navegação está escondida (abaixo de 768 px).
    if (!enabled || !from || !next || width === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const to = edgesOf(next, track)
    const stretched = { left: Math.min(from.left, to.left), right: Math.max(from.right, to.right) }
    const frames = [
      { edges: from, offset: 0, easing: STRETCH_EASE },
      { edges: stretched, offset: STRETCH, easing: RELEASE_EASE },
      { edges: to, offset: 1, easing: 'linear' },
    ]
    const animate = (piece: Element, position: (edges: Edges) => number) =>
      piece.animate(
        frames.map(({ edges, offset, easing }) => ({ transform: `translateX(${position(edges)}px)`, offset, easing })),
        { duration: DURATION, fill: 'both' },
      )
    capsule.dataset.moving = ''
    const outer = animate(rightPiece, ({ right }) => right - width)
    // Dentro da outra: desconta o quanto a de fora andou.
    const inner = animate(leftPiece, ({ left, right }) => left - right + width)
    animations.current = [outer, inner]
    inner.onfinish = stop
  }, [capsuleRef, enabled, pathname])
}
