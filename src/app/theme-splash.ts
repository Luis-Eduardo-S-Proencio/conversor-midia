/**
 * A tinta da troca de tema no celular e no tablet. A do computador (`theme-ink.ts`) recorta a página inteira a cada
 * quadro, e num celular isso travava a tela. Aqui, cada mancha é desenhada uma vez, pequena, e só cresce (`transform`),
 * o que a placa gráfica faz sozinha, mesmo com a página ocupada. A última mancha tem a cor de fundo do tema novo: ele é
 * trocado por baixo, com a tela toda coberta, e aparece quando ela some.
 */
import { drop, smoothLoop } from './theme-ink'

const TURN = Math.PI * 2
/** Lado da folha de cada mancha, em px da página e da imagem: ampliada, a borda só fica um pouco macia. */
const SHEET = 512
const SHEET_PIXELS = 1024

const GROW_MS = 520
const FADE_MS = 220
/** Atraso de cada mancha depois da de fora: a faixa colorida que aparece na borda. */
const LAGS = [0, 45, 100] as const

export interface SplashArea {
  /** O ponto de onde a tinta sai. */
  x: number
  y: number
  width: number
  height: number
  /** A distância do ponto até o canto mais longe. */
  radius: number
}

/** As cores das manchas, de fora para dentro: o degradê da marca, o tom do meio e o fundo do tema novo. */
export interface SplashColors {
  brand: readonly [string, string]
  inner: string
  page: string
}

export interface Splash {
  /** Tira a tinta da tela na hora. Antes de `onCovered`, ele não é mais chamado. */
  stop: () => void
}

/** Uma mancha em volta do zero, com escorridos: até onde ela cobre em toda direção (`inside`) e até onde chega. */
export function blob(random: () => number = Math.random): { path: string; inside: number; outside: number } {
  const between = (from: number, to: number) => from + random() * (to - from)
  const waves = [2, 3, 5, 8].map((lobes) => ({ lobes, phase: between(0, TURN), size: between(0.03, 0.06) / Math.sqrt(lobes) }))
  const runs = Array.from({ length: 11 }, (_, i) => ({
    angle: ((i + between(-0.35, 0.35)) / 11) * TURN,
    width: between(0.07, 0.15),
    length: between(0.08, 0.34),
    tip: between(0.015, 0.035),
  }))
  // Em centenas: as curvas são escritas com uma casa decimal.
  const size = 100
  const radii = Array.from({ length: 120 }, (_, i) => {
    const angle = (i / 120) * TURN
    let r = 1 + waves.reduce((sum, wave) => sum + wave.size * Math.sin(wave.lobes * angle + wave.phase), 0)
    for (const run of runs) {
      const off = Math.atan2(Math.sin(angle - run.angle), Math.cos(angle - run.angle)) / run.width
      r += run.length * Math.exp(-off * off)
    }
    return r * size
  })
  const edge = radii.map((r, i): [number, number] => [r * Math.cos((i / 120) * TURN), r * Math.sin((i / 120) * TURN)])
  const tips = runs.map(({ angle, length, tip }) => {
    const r = (1.02 + length * 1.25) * size
    return { r: r + tip * 1.4 * size, path: drop(r * Math.cos(angle), r * Math.sin(angle), angle, tip * 1.4 * size, tip * size) }
  })
  return {
    path: smoothLoop(edge) + tips.map((tip) => tip.path).join(''),
    // 3% a menos: entre dois pontos, a curva pode passar um pouco por dentro.
    inside: Math.min(...radii) * 0.97,
    outside: Math.max(...radii, ...tips.map((tip) => tip.r)) + 1,
  }
}

function sheet(width: number, height: number, pixels: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * pixels)
  canvas.height = Math.round(height * pixels)
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  const context = canvas.getContext('2d')
  context?.scale(pixels, pixels)
  return [canvas, context]
}

/** Se o navegador tem como pôr a tinta por cima de tudo, até do menu aberto (a camada superior, a mesma do `dialog`). */
export const canSplash = () => typeof HTMLElement.prototype.showPopover === 'function'

/**
 * Espalha a tinta a partir de um ponto. `onCovered` é chamado com a tela toda coberta (a hora de trocar o tema), e
 * `onEnd`, quando ela já saiu da tela.
 */
export function splash({ x, y, width, height, radius }: SplashArea, colors: SplashColors, onCovered: () => void, onEnd: () => void): Splash {
  const cover = document.createElement('div')
  cover.className = 'theme-splash'
  cover.popover = 'manual'
  cover.setAttribute('aria-hidden', 'true')

  const brandFill = (context: CanvasRenderingContext2D, left: number, top: number, right: number, bottom: number) => {
    const gradient = context.createLinearGradient(left, top, right, bottom)
    gradient.addColorStop(0, colors.brand[0])
    gradient.addColorStop(1, colors.brand[1])
    return gradient
  }

  // Os respingos caem na frente da mancha: uma folha só, do tamanho da tela.
  const [drops, dropsContext] = sheet(width, height, 1)
  if (dropsContext) {
    dropsContext.fillStyle = brandFill(dropsContext, 0, 0, width, height)
    for (let i = 0; i < 26; i++) {
      const atX = Math.random() * width
      const atY = Math.random() * height
      const size = 2 + 17 * Math.random() ** 3
      dropsContext.fill(new Path2D(drop(atX, atY, Math.atan2(atY - y, atX - x), size * (1 + Math.random() * 0.45), size)))
    }
  }
  drops.style.transformOrigin = `${x}px ${y}px`

  const { path, inside, outside } = blob()
  const shape = new Path2D(path)
  // A mancha ocupa a folha toda; crescida, o que ela cobre em toda direção passa do canto mais longe.
  const share = SHEET / 2 / outside
  const full = radius / (inside * share)
  const blobs = [null, colors.inner, colors.page].map((color) => {
    const [canvas, context] = sheet(SHEET, SHEET, SHEET_PIXELS / SHEET)
    if (context) {
      context.translate(SHEET / 2, SHEET / 2)
      context.scale(share, share)
      context.fillStyle = color ?? brandFill(context, -inside, -inside, inside, inside)
      context.fill(shape)
    }
    canvas.style.left = `${x - SHEET / 2}px`
    canvas.style.top = `${y - SHEET / 2}px`
    return canvas
  })

  cover.append(drops, ...blobs)
  document.body.append(cover)
  cover.showPopover()

  const spreading = [
    drops.animate(
      [
        { transform: 'scale(.25)', opacity: 0 },
        { opacity: 1, offset: 0.3 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 420, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'both' },
    ),
    ...blobs.map((canvas, i) =>
      canvas.animate([{ transform: 'scale(0)' }, { transform: `scale(${full})` }], {
        duration: GROW_MS,
        delay: LAGS[i] ?? 0,
        // Termina ainda depressa: frear no fim só deixaria a tela lisa por mais tempo.
        easing: 'cubic-bezier(.45, .05, .75, .8)',
        fill: 'both',
      }),
    ),
  ]

  let stopped = false
  let covered = false
  const stop = () => {
    stopped = true
    cover.remove()
  }

  const nextFrame = () => new Promise(requestAnimationFrame)
  const run = async () => {
    await Promise.all(spreading.map((animation) => animation.finished))
    if (stopped) return
    covered = true
    onCovered()
    // Só clareia depois de o tema novo estar pintado: a parte demorada da troca fica escondida pela tinta.
    await nextFrame()
    await nextFrame()
    await cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' }).finished
    if (stopped) return
    stop()
    onEnd()
  }
  run().catch((error: unknown) => {
    // Tirada da tela no meio (outro toque): quem chamou `stop` já cuidou do tema.
    if (stopped) return
    // Qualquer outra falha: a tinta nunca fica presa na tela, e o tema pedido vale.
    if (import.meta.env.DEV) console.error(error)
    stop()
    if (!covered) onCovered()
    onEnd()
  })
  return { stop }
}
