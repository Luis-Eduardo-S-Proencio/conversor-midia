/**
 * O logo pintado com tinta (a pedido, 19/12/2026): a mancha vira o símbolo e solta gotas, as lâminas se abrem e o nome é
 * pintado com as cores da marca até ficar na cor dele. Combina com a troca de tema (`app/theme-ink.ts`).
 */

/** As gotas: para onde vão e o tamanho, em lados do símbolo, e quanto têm da cor final do degradê. */
export const LOGO_DROPS = [
  { x: -0.95, y: -0.5, size: 0.13, end: 0 },
  { x: -0.6, y: 0.85, size: 0.09, end: 25 },
  { x: 0.3, y: -0.98, size: 0.1, end: 60 },
  { x: 0.5, y: 0.95, size: 0.15, end: 100 },
  { x: -1.1, y: 0.25, size: 0.07, end: 0 },
  { x: 0.85, y: -0.75, size: 0.08, end: 100 },
] as const

/** Quanto dura a pintura inteira: o nome, que é o último a terminar. */
const PAINT_MS = 1500
const EASE_OUT = 'cubic-bezier(.2, .8, .2, 1)'
const SPRING = 'cubic-bezier(.34, 1.56, .64, 1)'

/** Mancha de borda ondulada em volta do meio, em porcentagem do símbolo. */
function blot(radius: number, phase: number): string {
  const points = Array.from({ length: 40 }, (_, i) => {
    const angle = (i / 40) * Math.PI * 2
    const r = radius * (1 + 0.16 * Math.sin(angle * 3 + phase) + 0.1 * Math.sin(angle * 5 - phase))
    return `${(50 + Math.cos(angle) * r).toFixed(1)}% ${(50 + Math.sin(angle) * r).toFixed(1)}%`
  })
  return `polygon(${points.join(', ')})`
}

/** A parte do nome já pintada, da esquerda até `x` (em porcentagem), com a borda ondulada. */
function brushed(x: number, phase: number): string {
  const edge = Array.from({ length: 13 }, (_, i) => `${(x + 6 * Math.sin(i * 1.1 + phase)).toFixed(1)}% ${-10 + i * 10}%`)
  return `polygon(-5% -10%, ${edge.join(', ')}, -5% 110%)`
}

/**
 * Os quadros do nome enchendo de tinta de baixo para cima, com a superfície balançando: a parte cheia ou a que ainda
 * está vazia, cortadas pela mesma linha.
 */
function fillFrames(side: 'full' | 'empty'): Keyframe[] {
  const far = side === 'full' ? 115 : -15
  return Array.from({ length: 9 }, (_, step) => {
    const t = step / 8
    const surface = Array.from({ length: 25 }, (_, i) => `${(-5 + (i * 110) / 24).toFixed(1)}% ${(112 - 124 * t + 9 * Math.sin(i * 0.55 + t * 8)).toFixed(1)}%`)
    return { clipPath: `polygon(-5% ${far}%, ${surface.join(', ')}, 105% ${far}%)` }
  })
}

export interface LogoParts {
  /** O ladrilho do símbolo, com as lâminas dentro. */
  mark: Element
  drops: readonly Element[]
  name: Element
  /** O nome com as cores da marca, por cima do outro. */
  paint: Element
}

/** Pinta o logo. No fim, tudo volta a ser o logo parado, sem nada por cima. */
export function paintLogo({ mark, drops, name, paint }: LogoParts): Animation[] {
  const { width } = mark.getBoundingClientRect()
  // `backwards`: antes da vez de cada parte, ela já fica como no começo da pintura; depois, não sobra nada.
  const animate = (part: Element, frames: Keyframe[], duration: number, delay: number, easing: string) =>
    part.animate(frames, { duration, delay, easing, fill: 'backwards' })

  return [
    animate(
      mark,
      [0, 0.25, 0.5, 0.75, 1].map((t) => ({ clipPath: blot(4 + 100 * t, t * 4) })),
      820,
      60,
      'cubic-bezier(.3, .1, .2, 1)',
    ),
    ...[...mark.querySelectorAll('path')].map((blade, i) =>
      animate(blade, [{ transform: 'scale(.2) rotate(-70deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], 620, 260 + i * 70, SPRING),
    ),
    ...drops.map((drop, i) => {
      const { x, y } = LOGO_DROPS[i] ?? LOGO_DROPS[0]
      const at = (share: number, fall: number, scale: number) => `translate(${x * width * share}px, ${y * width * fall}px) scale(${scale})`
      return animate(
        drop,
        [
          { transform: 'scale(.4)', opacity: 1 },
          { transform: at(0.72, 0.72, 1.1), opacity: 1, offset: 0.55 },
          { transform: at(0.78, 0.86, 0), opacity: 1 },
        ],
        900,
        260 + i * 22,
        EASE_OUT,
      )
    }),
    animate(name, [{ opacity: 0 }, { opacity: 0, offset: 0.62 }, { opacity: 1 }], PAINT_MS, 0, 'linear'),
    animate(paint, [{ opacity: 1 }, { opacity: 1, offset: 0.62 }, { opacity: 0 }], PAINT_MS, 0, 'linear'),
    animate(
      paint,
      [0, 0.33, 0.66, 1].map((t) => ({ clipPath: brushed(-8 + 120 * t, t * 7) })),
      800,
      300,
      'ease-in-out',
    ),
  ]
}

/**
 * Só o nome, com o mouse em cima: ele enche com as cores da marca, como um líquido subindo, e fica assim, com o símbolo
 * parado (escolhido entre oito). O nome de sempre sai pela mesma linha, para não aparecer em volta das letras pintadas.
 * `reverse()` esvazia.
 */
export function tintName({ name, paint }: Pick<LogoParts, 'name' | 'paint'>): Animation[] {
  const options: KeyframeAnimationOptions = { duration: 720, easing: 'ease-out', fill: 'both' }
  return [
    name.animate(fillFrames('empty'), options),
    paint.animate(
      fillFrames('full').map((frame) => ({ ...frame, opacity: 1 })),
      options,
    ),
  ]
}
