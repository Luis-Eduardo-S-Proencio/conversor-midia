/**
 * A mancha de tinta da troca de tema no computador (no toque, `theme-splash.ts`): só as formas. Três camadas, uma
 * dentro da outra (o degradê da marca, um tom do meio e o tema novo), espalham-se do ponto tocado: borda irregular,
 * escorridos que avançam e respingos que caem na frente dela. Cada camada vira os quadros de um `clip-path: path(...)`;
 * todos têm os mesmos comandos, na mesma ordem, para o navegador passar de um ao outro.
 */

export const INK_MS = 1150
/** No celular, mais curta: a página fica sem receber toques enquanto a tinta corre. */
export const INK_TOUCH_MS = 900

const STEPS = 16
const TURN = Math.PI * 2
/** Até onde a mancha vai, em raios: com a borda mais recuada possível, ainda cobre a tela. */
const REACH = 1.45
const ROUGHNESS = 0.13

/**
 * Cada camada sai um pouco depois da de fora; a diferença é a faixa colorida que aparece na borda. Os respingos são
 * gotas da cor de fora: a camada do meio põe só um brilho pequeno no alto delas (`shift`), e a de dentro, nada.
 */
const LAYERS = [
  { lag: 0, drop: 1, shift: 0 },
  { lag: 0.045, drop: 0.26, shift: 0.36 },
  { lag: 0.1, drop: 0, shift: 0 },
] as const

/** Quanto detalhe a mancha tem. Cada ponto da borda e cada gota é recortado de novo a cada quadro da tela. */
export interface InkDetail {
  layers: ReadonlyArray<{ lag: number; drop: number; shift: number }>
  edgePoints: number
  runs: number
  splashes: number
}

export const FULL_INK: InkDetail = { layers: LAYERS, edgePoints: 120, runs: 15, splashes: 34 }

/**
 * No celular (21/12/2026, a pedido: a "tinta que revela"): o tema novo aparece direto dentro da mancha, sem o tom do
 * meio, só com a faixa da marca na borda; metade dos pontos e menos escorridos e respingos, para o celular aguentar.
 */
export const LIGHT_INK: InkDetail = { layers: [LAYERS[0], { lag: 0.08, drop: 0, shift: 0 }], edgePoints: 60, runs: 10, splashes: 14 }

export interface InkArea {
  /** O ponto de onde a tinta sai. */
  x: number
  y: number
  width: number
  height: number
  /** A distância do ponto até o canto mais longe, com folga. */
  radius: number
}

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const easeOut = (value: number) => 1 - (1 - value) ** 3
const px = (value: number) => value.toFixed(1)

/** Quanto a mancha já avançou: cai devagar, dispara e termina assentando. */
const spread = (t: number) => 0.18 * t + 0.82 * t * t * (3 - 2 * t)

/** Curva fechada e suave pelos pontos (Catmull-Rom escrita em Béziers). */
export function smoothLoop(points: ReadonlyArray<readonly [number, number]>): string {
  const at = (index: number) => points[(index + points.length) % points.length] ?? [0, 0]
  const [startX, startY] = at(0)
  let path = `M${px(startX)} ${px(startY)}`
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = at(i - 1)
    const [bx, by] = at(i)
    const [cx, cy] = at(i + 1)
    const [dx, dy] = at(i + 2)
    path += `C${[bx + (cx - ax) / 6, by + (cy - ay) / 6, cx - (dx - bx) / 6, cy - (dy - by) / 6, cx, cy].map(px).join(' ')}`
  }
  return `${path}Z`
}

/** Gota: uma elipse esticada na direção em que voou. */
export function drop(x: number, y: number, angle: number, long: number, short: number): string {
  const dx = long * Math.cos(angle)
  const dy = long * Math.sin(angle)
  const arc = `A${px(long)} ${px(short)} ${px((angle * 360) / TURN)} 0 1`
  return `M${px(x - dx)} ${px(y - dy)}${arc} ${px(x + dx)} ${px(y + dy)}${arc} ${px(x - dx)} ${px(y - dy)}Z`
}

/** Os quadros de cada camada, de fora para dentro. `random` como o `Math.random`: cada troca sai diferente. */
export function inkFrames({ x, y, width, height, radius }: InkArea, random: () => number = Math.random, detail: InkDetail = FULL_INK): Keyframe[][] {
  const { edgePoints } = detail
  const between = (from: number, to: number) => from + random() * (to - from)
  const scale = Math.min(1.25, Math.max(0.6, Math.min(width, height) / 800))

  const waves = [2, 3, 5, 8, 13].map((lobes) => ({ lobes, phase: between(0, TURN), drift: between(-1.2, 1.2), size: between(0.6, 1) / Math.sqrt(lobes) }))
  const total = waves.reduce((sum, wave) => sum + wave.size, 0)
  const runs = Array.from({ length: detail.runs }, (_, i) => ({
    angle: ((i + between(-0.35, 0.35)) / detail.runs) * TURN,
    width: between(0.06, 0.15),
    length: between(0.06, 0.24) * radius,
    tip: between(9, 22) * scale,
  }))
  // Respingos: poucos grandes e muitos pequenos, só onde a tela os mostra.
  const splashes = Array.from({ length: detail.splashes }, () => {
    const atX = between(0, width)
    const atY = between(0, height)
    return {
      x: atX,
      y: atY,
      angle: Math.atan2(atY - y, atX - x),
      distance: Math.max(1, Math.hypot(atX - x, atY - y)),
      size: (3 + 40 * random() ** 3) * scale,
      stretch: between(1, 1.45),
    }
  })

  const shape = (t: number, dropShare: number, shift: number) => {
    const front = REACH * radius * spread(t)
    // Os escorridos saem com a mancha e são alcançados por ela.
    const running = Math.sin(Math.PI * clamp(t * 1.15)) * clamp(t * 6)
    const edge = Array.from({ length: edgePoints }, (_, i): [number, number] => {
      const angle = (i / edgePoints) * TURN
      const wave = waves.reduce((sum, each) => sum + each.size * Math.sin(each.lobes * angle + each.phase + each.drift * t), 0) / total
      let r = front * (1 + ROUGHNESS * wave)
      for (const run of runs) {
        const off = Math.atan2(Math.sin(angle - run.angle), Math.cos(angle - run.angle)) / run.width
        r += run.length * running * Math.exp(-off * off)
      }
      return [x + r * Math.cos(angle), y + r * Math.sin(angle)]
    })
    const tips = runs.map((run) => {
      const r = front + run.length * running * 1.22
      const size = run.tip * running
      return drop(x + r * Math.cos(run.angle) - size * shift, y + r * Math.sin(run.angle) - size * shift, run.angle, size * 1.35 * dropShare, size * dropShare)
    })
    const drops = splashes.map((splash) => {
      const size = splash.size * easeOut(clamp((front / splash.distance - 0.18) / 0.3))
      return drop(splash.x - size * shift, splash.y - size * shift, splash.angle, size * splash.stretch * dropShare, size * dropShare)
    })
    return smoothLoop(edge) + tips.join('') + drops.join('')
  }

  return detail.layers.map(({ lag, drop: dropShare, shift }) =>
    Array.from({ length: STEPS + 1 }, (_, step) => {
      const offset = step / STEPS
      return { offset, clipPath: `path("${shape(clamp((offset - lag) / (1 - lag)), dropShare, shift)}")` }
    }),
  )
}
