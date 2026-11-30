/** Marcadores de lista no começo da linha: "•", "1.", "a)", "IV -". */

export type MarkerKind = 'bullet' | 'decimal' | 'lowerLetter' | 'upperLetter' | 'lowerRoman' | 'upperRoman' | 'outline'

export interface Marker {
  kind: MarkerKind
  /** O marcador como está escrito ("a)"). */
  text: string
  /** Posição na sequência (a) = 1, b) = 2); só nos numerados simples. */
  value?: number
  /** O que vem em volta do número: "(%1)", "%1.", "%1)". */
  pattern?: string
}

/** Bolinhas, quadradinhos, traços e setas; os de código F0xx são os das fontes Symbol e Wingdings. */
const BULLET = /^[•◦▪▫●○■□◆◇➢➤►▶‣⁃∙·✓✔❖*–—-]$/
const isSymbolBullet = (char: string) => {
  const code = char.codePointAt(0) ?? 0
  return code >= 0xf020 && code <= 0xf0ff
}
/** Símbolos das fontes Symbol e Wingdings (código sem o F000) → o caractere comum equivalente. */
const SYMBOL_BULLETS: Readonly<Record<number, string>> = {
  0xa7: '▪',
  0xa8: '◦',
  0x6e: '■',
  0x6f: '□',
  0x71: '❑',
  0x76: '❖',
  0xd8: '➢',
  0xe0: '→',
  0xe8: '➔',
  0xfc: '✓',
  0xfb: '✗',
}

/** O marcador num caractere que qualquer fonte mostra. */
export function plainBullet(text: string, font: string): string {
  const code = text.codePointAt(0) ?? 0
  if (code >= 0xf000 && code <= 0xf0ff) return font === 'Symbol' ? '•' : (SYMBOL_BULLETS[code - 0xf000] ?? '•')
  return text === '·' || text === '∙' ? '•' : text
}

/** Traços e asteriscos também abrem frases comuns: só valem como marcador com espaço depois. */
export const isWeakBullet = (text: string) => /^[*–—-]$/.test(text)

const ROMAN = /^(?=[ivxlc])(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})$/i

const ROMAN_VALUES: Readonly<Record<string, number>> = { i: 1, v: 5, x: 10, l: 50, c: 100 }

export function romanValue(text: string): number {
  const digits = Array.from(text.toLowerCase(), (char) => ROMAN_VALUES[char] ?? 0)
  return digits.reduce((sum, digit, index) => sum + (digit < (digits[index + 1] ?? 0) ? -digit : digit), 0)
}

/** Lê o marcador de uma palavra isolada; `null` quando a palavra é texto comum. */
export function parseMarker(word: string): Marker | null {
  if (BULLET.test(word) || (Array.from(word).length === 1 && isSymbolBullet(word))) return { kind: 'bullet', text: word }
  const simple = /^(\(?)([a-z]{1,5}|\d{1,3})([.)]|\.\))$/i.exec(word)
  if (simple) {
    const [, open = '', body = '', close = ''] = simple
    const pattern = `${open}%1${close}`
    if (/^\d/.test(body)) return { kind: 'decimal', text: word, value: Number(body), pattern }
    const lower = body === body.toLowerCase()
    if (body.length > 1 || /^[ivx]$/i.test(body)) {
      if (ROMAN.test(body) && (lower || body === body.toUpperCase())) {
        return { kind: lower ? 'lowerRoman' : 'upperRoman', text: word, value: romanValue(body), pattern }
      }
      if (body.length > 1) return null
    }
    return { kind: lower ? 'lowerLetter' : 'upperLetter', text: word, value: body.toLowerCase().charCodeAt(0) - 96, pattern }
  }
  if (/^\d{1,2}(\.\d{1,2}){1,5}\.?$/.test(word)) return { kind: 'outline', text: word }
  return null
}

/**
 * "i)" sozinho tanto pode ser algarismo romano quanto a letra i: vale o que continua a sequência anterior.
 */
export function continueSequence(previous: Marker | undefined, marker: Marker): Marker {
  const letter = /^\(?([a-z])[.)]/i.exec(marker.text)?.[1]
  if (!letter || !previous?.value) return marker
  const asLetter = letter.toLowerCase().charCodeAt(0) - 96
  const isLetterList = previous.kind === 'lowerLetter' || previous.kind === 'upperLetter'
  if (isLetterList && previous.value + 1 === asLetter) return { ...marker, kind: previous.kind, value: asLetter }
  return marker
}
