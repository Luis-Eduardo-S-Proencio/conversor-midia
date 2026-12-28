/** Cores da interface de escolha: matiz, saturação e brilho (a roda), o código HEX e as cores prontas. */

export interface Hsv {
  /** De 0 a 360. */
  hue: number
  /** De 0 (branco, no meio da roda) a 1 (na beirada). */
  saturation: number
  /** De 0 (preto) a 1. */
  brightness: number
}

const clamp = (value: number) => Math.min(1, Math.max(0, value))

export function hsvToHex({ hue, saturation, brightness }: Hsv): string {
  const channel = (offset: number) => {
    const k = (offset + (((hue % 360) + 360) % 360) / 60) % 6
    const value = clamp(brightness) * (1 - clamp(saturation) * Math.max(0, Math.min(k, 4 - k, 1)))
    return Math.round(value * 255).toString(16).padStart(2, '0')
  }
  return `#${channel(5)}${channel(3)}${channel(1)}`
}

/** "#rrggbb" em matiz, saturação e brilho; sem cor (branco, cinza, preto), o matiz é 0. */
export function hexToHsv(hex: string): Hsv {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((from) => Number.parseInt(hex.slice(from, from + 2), 16) / 255)
  const most = Math.max(red, green, blue)
  const range = most - Math.min(red, green, blue)
  const sector = range === 0 ? 0 : most === red ? ((green - blue) / range + 6) % 6 : most === green ? (blue - red) / range + 2 : (red - green) / range + 4
  return { hue: sector * 60, saturation: most === 0 ? 0 : range / most, brightness: most }
}

const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i

/** "#abc", "abc" e "aabbcc" viram "#aabbcc"; `null` quando não é uma cor. */
export function normalizeHex(text: string): string | null {
  const digits = HEX.exec(text.trim())?.[1]
  if (!digits) return null
  return `#${digits.length === 3 ? Array.from(digits, (digit) => digit + digit).join('') : digits}`.toLowerCase()
}

/** As mais comuns primeiro (pedido do usuário, 28/12/2026): são as que aparecem sem rolar no celular. */
export const READY_COLORS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '#000000', name: 'Preto' },
  { value: '#ffffff', name: 'Branco' },
  { value: '#00a650', name: 'Verde' },
  { value: '#0a66ff', name: 'Azul' },
  { value: '#f01414', name: 'Vermelho' },
  { value: '#ffd60a', name: 'Amarelo' },
  { value: '#ff8a00', name: 'Laranja' },
  { value: '#ff4fa3', name: 'Rosa' },
  { value: '#8b3ff5', name: 'Roxo' },
  { value: '#8b5a2b', name: 'Marrom' },
  { value: '#8e8e93', name: 'Cinza' },
  { value: '#5ac8fa', name: 'Azul claro' },
  { value: '#14285f', name: 'Azul-marinho' },
  { value: '#f1dfc0', name: 'Bege' },
]
