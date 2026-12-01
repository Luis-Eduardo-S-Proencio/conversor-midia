/** Senhas aleatórias, com o gerador criptográfico do navegador e sem viés. */

export interface PasswordOptions {
  length: number
  lower: boolean
  upper: boolean
  digits: boolean
  symbols: boolean
  /** Sem letras que se confundem (l, 1, I, O, 0). */
  clear: boolean
}

const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%&*()-_=+[]{};:,.?' }
const CONFUSING = new Set('l1IO0o|')

type Random = (max: number) => number

/** Número de 0 a `max` − 1, com a mesma chance para todos (descarta a sobra que daria viés). */
export const cryptoRandom: Random = (max) => {
  const limit = Math.floor(0x1_0000_0000 / max) * max
  const buffer = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buffer)
    const value = buffer[0] ?? 0
    if (value < limit) return value % max
  }
}

function groups(options: PasswordOptions): string[] {
  const chosen = (Object.keys(SETS) as Array<keyof typeof SETS>).filter((key) => options[key]).map((key) => SETS[key])
  return options.clear ? chosen.map((set) => Array.from(set).filter((char) => !CONFUSING.has(char)).join('')) : chosen
}

export function makePassword(options: PasswordOptions, random: Random = cryptoRandom): string {
  const sets = groups(options)
  if (sets.length === 0) return ''
  const all = sets.join('')
  const pick = (set: string) => set[random(set.length)] ?? ''
  // Pelo menos uma letra de cada tipo pedido; o resto, de qualquer um.
  const chars = sets.slice(0, options.length).map(pick)
  while (chars.length < options.length) chars.push(pick(all))
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const other = random(index + 1)
    ;[chars[index], chars[other]] = [chars[other] ?? '', chars[index] ?? '']
  }
  return chars.join('')
}

/** Força em bits: quantas tentativas, em potência de 2, alguém precisaria fazer. */
export function entropyBits(options: PasswordOptions): number {
  const size = groups(options).join('').length
  return size === 0 ? 0 : Math.floor(options.length * Math.log2(size))
}

export function strengthLabel(bits: number): string {
  if (bits < 40) return 'Fraca'
  if (bits < 60) return 'Razoável'
  return bits < 80 ? 'Forte' : 'Muito forte'
}
