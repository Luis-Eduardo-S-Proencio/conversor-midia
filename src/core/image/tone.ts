/**
 * Corrigir cor e luz (Melhorar imagem), só em fotos: uma foto lavada ganha contraste, uma escura ganha luz nos tons
 * médios, e uma cor que tomou conta da foto toda é reduzida pela metade. Tudo com teto baixo, e só quando a medida
 * passa de um limite: foto que já está boa não muda.
 */
import type { Pixels } from './filters'

export interface ToneFix {
  /** Tons de entrada que viram o preto e o branco (0 a 255). */
  black: number
  white: number
  /** Menor que 1 clareia os tons médios. */
  gamma: number
  /** Quanto multiplicar cada canal, para tirar a cor dominante. */
  gains: readonly [number, number, number]
}

const LUMA = [0.299, 0.587, 0.114] as const

/** O tom abaixo do qual está `share` dos pixels. */
function percentile(counts: Uint32Array, total: number, share: number): number {
  let seen = 0
  for (let tone = 0; tone < 256; tone += 1) {
    seen += counts[tone] ?? 0
    if (seen >= total * share) return tone
  }
  return 255
}

/** Contraste: no máximo 15% a mais, e até 16 tons cortados em cada ponta. */
const MOST_STRETCH = 1.15
const MOST_CUT = 16
/** Ponta que já chega a este tanto do preto ou do branco não precisa de contraste. */
const NEAR_END = 12
/** Meio-tom de uma foto escura, e até onde clarear. */
const DARK_MEDIAN = 70
const LEAST_GAMMA = 0.78
/** Cor dominante: só acima de 5% de diferença, tirada pela metade e no máximo 10%. */
const CAST = 0.05
const MOST_GAIN = 0.1

/** O ajuste desta foto (uma cópia pequena basta), ou `null` quando não precisa de nenhum. */
export function toneFixFor({ data }: Pixels): ToneFix | null {
  const counts = new Uint32Array(256)
  const neutral = [0, 0, 0]
  let total = 0
  let neutrals = 0
  for (let at = 0; at < data.length; at += 4) {
    if ((data[at + 3] ?? 0) < 128) continue
    const [r, g, b] = [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0]
    const light = LUMA[0] * r + LUMA[1] * g + LUMA[2] * b
    counts[Math.min(255, Math.round(light))] = (counts[Math.min(255, Math.round(light))] ?? 0) + 1
    total += 1
    // Quase cinza e nem claro nem escuro demais: é onde a cor dominante aparece sem se confundir com a do objeto.
    if (light > 40 && light < 230 && Math.max(r, g, b) - Math.min(r, g, b) < 0.25 * light) {
      neutral[0] = (neutral[0] ?? 0) + r / light
      neutral[1] = (neutral[1] ?? 0) + g / light
      neutral[2] = (neutral[2] ?? 0) + b / light
      neutrals += 1
    }
  }
  if (total === 0) return null

  const low = percentile(counts, total, 0.005)
  const high = percentile(counts, total, 0.995)
  let black = low > NEAR_END ? Math.min(MOST_CUT, low - 4) : 0
  let white = high < 255 - NEAR_END ? 255 - Math.min(MOST_CUT, 251 - high) : 255
  const stretch = 255 / (white - black)
  if (stretch > MOST_STRETCH) {
    const keep = (255 - 255 / MOST_STRETCH) / (black + 255 - white)
    black *= keep
    white = 255 - (255 - white) * keep
  }

  const median = percentile(counts, total, 0.5)
  // Escura, mas com claros de verdade (uma cena noturna com luzes): clarear só um pouco.
  const gamma = median < DARK_MEDIAN ? Math.max(high > 200 ? 0.88 : LEAST_GAMMA, 1 - (DARK_MEDIAN - median) / 160) : 1

  // Com poucos pixels neutros, a cor é da cena (um pôr do sol, uma parede vermelha), e não um defeito.
  const casts = neutrals >= total * 0.2 ? neutral.map((sum) => sum / neutrals) : [1, 1, 1]
  const gain = (channel: number) => {
    const cast = casts[channel] ?? 1
    return Math.abs(cast - 1) > CAST ? Math.min(1 + MOST_GAIN, Math.max(1 - MOST_GAIN, 1 + (1 / cast - 1) / 2)) : 1
  }
  const gains = [gain(0), gain(1), gain(2)] as const
  if (black < 1 && white > 254 && gamma > 0.98 && gains.every((value) => value === 1)) return null
  return { black, white, gamma, gains }
}

/** Aplica o ajuste, no lugar. */
export function applyTone(data: Uint8ClampedArray, { black, white, gamma, gains }: ToneFix): void {
  const curves = gains.map((gain) => Float32Array.from({ length: 256 }, (_, tone) => 255 * Math.min(1, Math.max(0, (tone * gain - black) / (white - black))) ** gamma))
  for (let at = 0; at < data.length; at += 4) {
    for (let channel = 0; channel < 3; channel += 1) data[at + channel] = curves[channel]?.[data[at + channel] ?? 0] ?? 0
  }
}
