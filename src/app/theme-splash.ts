/**
 * A tinta da troca de tema no celular e no tablet. A do computador (`theme-ink.ts`) recorta a página inteira a cada
 * quadro, e num celular isso travava a tela. Aqui, cada mancha é desenhada uma vez, pequena, e só cresce (`transform`),
 * o que a placa gráfica faz sozinha, mesmo com a página ocupada. Com a tela toda coberta pelo tom do meio, o tema é
 * trocado por baixo, e o novo se abre a partir do mesmo ponto, por um furo em forma de mancha que só cresce. Antes, a
 * última mancha tinha a cor de fundo do tema novo e sumia devagar: indo para o escuro, a tela ficava toda preta.
 */
import { drop, smoothLoop } from './theme-ink'

const TURN = Math.PI * 2
/** Lado da folha de cada mancha, em px da página e da imagem: ampliada, a borda só fica um pouco macia. */
const SHEET = 512
const SHEET_PIXELS = 1024

const GROW_MS = 520
/** Atraso de cada mancha depois da de fora: a faixa colorida que aparece na borda. */
const LAGS = [0, 60] as const

const OPEN_MS = 500
/** Raio do furo desenhado, em px: ele abre bem menor (`HOLE_FROM`) e cresce até passar do canto mais longe. */
const HOLE = 40
const HOLE_FROM = 0.05
/** A faixa da marca em volta do furo, em parte do raio dele: cresce junto, como uma onda. */
const RIM = 0.16
const HOLE_PIXELS = 4
/** Folga das tampas em volta do furo: elas se encostam por baixo da folha, sem fresta entre elas. */
const SEAM = 2

export interface SplashArea {
  /** O ponto de onde a tinta sai. */
  x: number
  y: number
  width: number
  height: number
  /** A distância do ponto até o canto mais longe. */
  radius: number
}

/** As cores das manchas, de fora para dentro: o degradê da marca e o tom do meio, que cobre a tela na troca. */
export interface SplashColors {
  brand: readonly [string, string]
  inner: string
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

function brandGradient(context: CanvasRenderingContext2D, brand: SplashColors['brand'], from: number, to: number): CanvasGradient {
  const gradient = context.createLinearGradient(from, from, to, to)
  gradient.addColorStop(0, brand[0])
  gradient.addColorStop(1, brand[1])
  return gradient
}

/**
 * A saída da tinta: o tom do meio cobrindo a tela, com um furo em forma de mancha (e a faixa da marca na borda dele)
 * que cresce a partir do ponto e mostra o tema novo. O furo é uma folha pequena que só cresce; em volta dela, quatro
 * tampas lisas andam junto com a borda da folha (`translate`), e a tela fica coberta até o furo passar por ela. Tudo
 * só com `transform`, como a entrada.
 */
function opening({ x, y, width, height, radius }: SplashArea, colors: SplashColors): { parts: HTMLElement[]; start: () => Animation[] } {
  const { path, inside, outside } = blob()
  // Em px da página: o furo cobre `HOLE` em toda direção.
  const unit = HOLE / inside
  const rim = 1 + RIM
  const half = Math.ceil(outside * unit * rim) + SEAM * 2
  const [hole, context] = sheet(half * 2, half * 2, HOLE_PIXELS)
  if (context) {
    context.fillStyle = colors.inner
    context.fillRect(0, 0, half * 2, half * 2)
    context.translate(half, half)
    const shape = new Path2D(path)
    context.save()
    context.scale(unit * rim, unit * rim)
    context.fillStyle = brandGradient(context, colors.brand, -inside, inside)
    context.fill(shape)
    context.restore()
    context.scale(unit, unit)
    context.globalCompositeOperation = 'destination-out'
    context.fill(shape)
  }
  hole.style.left = `${x - half}px`
  hole.style.top = `${y - half}px`

  // Bem maiores que a tela: no celular, a barra de endereço pode sumir no meio.
  const reach = Math.max(width, height) * 2
  const lid = (left: number, top: number, lidWidth: number, lidHeight: number) => {
    const part = document.createElement('div')
    part.className = 'theme-splash-lid'
    Object.assign(part.style, { left: `${left}px`, top: `${top}px`, width: `${lidWidth}px`, height: `${lidHeight}px`, backgroundColor: colors.inner })
    return part
  }
  // Cada tampa encosta na borda da folha por dentro (`SEAM`): sem fresta mesmo arredondando os px.
  const lids = [
    { part: lid(x - reach, y - half - reach, reach * 2, reach + SEAM), axis: 'Y', side: 1 },
    { part: lid(x - reach, y + half - SEAM, reach * 2, reach + SEAM), axis: 'Y', side: -1 },
    { part: lid(x - half - reach, y - reach, reach + SEAM, reach * 2), axis: 'X', side: 1 },
    { part: lid(x + half - SEAM, y - reach, reach + SEAM, reach * 2), axis: 'X', side: -1 },
  ] as const

  // Termina com o furo passando do canto mais longe, em toda direção.
  const to = radius / HOLE + 0.02
  const timing: KeyframeAnimationOptions = { duration: OPEN_MS, easing: 'cubic-bezier(.3, .25, .7, .85)', fill: 'both' }
  // A borda da folha fica a `half × escala` do ponto: a tampa anda o que a borda andou desde o tamanho desenhado.
  const shift = (scale: number, side: number) => side * half * (1 - scale)
  return {
    parts: [hole, ...lids.map(({ part }) => part)],
    start: () => [
      hole.animate([{ transform: `scale(${HOLE_FROM})` }, { transform: `scale(${to})` }], timing),
      ...lids.map(({ part, axis, side }) =>
        part.animate([{ transform: `translate${axis}(${shift(HOLE_FROM, side)}px)` }, { transform: `translate${axis}(${shift(to, side)}px)` }], timing),
      ),
    ],
  }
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

  // Os respingos caem na frente da mancha: uma folha só, do tamanho da tela.
  const [drops, dropsContext] = sheet(width, height, 1)
  if (dropsContext) {
    dropsContext.fillStyle = brandGradient(dropsContext, colors.brand, 0, Math.max(width, height))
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
  const blobs = [null, colors.inner].map((color) => {
    const [canvas, context] = sheet(SHEET, SHEET, SHEET_PIXELS / SHEET)
    if (context) {
      context.translate(SHEET / 2, SHEET / 2)
      context.scale(share, share)
      context.fillStyle = color ?? brandGradient(context, colors.brand, -inside, inside)
      context.fill(shape)
    }
    canvas.style.left = `${x - SHEET / 2}px`
    canvas.style.top = `${y - SHEET / 2}px`
    return canvas
  })

  // Pronta desde já: depois da troca do tema, a página está ocupada, e a saída só precisa entrar na tela.
  const exit = opening({ x, y, width, height, radius }, colors)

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
    // Só abre depois de o tema novo estar pintado: a parte demorada da troca fica escondida pela tinta.
    await nextFrame()
    await nextFrame()
    if (stopped) return
    // A saída cobre a tela com a mesma cor no mesmo quadro em que a entrada sai: não há troca à vista.
    cover.replaceChildren(...exit.parts)
    await Promise.all(exit.start().map((animation) => animation.finished))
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
