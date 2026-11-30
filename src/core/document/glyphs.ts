/** Letras como o PDF as escreve: ligaduras, acentos separados, espaços e caracteres de controle. */

const LIGATURES: Readonly<Record<string, string>> = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' }

/** Acento escrito como letra à parte (LaTeX antigo) → o mesmo acento que se combina com a letra. */
const ACCENTS: Readonly<Record<string, string>> = {
  '\u00a8': '\u0308',
  '\u00b4': '\u0301',
  '\u0060': '\u0300',
  '\u02c6': '\u0302',
  '\u005e': '\u0302',
  '\u02dc': '\u0303',
  '\u007e': '\u0303',
  '\u00b8': '\u0327',
  '\u02c7': '\u030c',
  '\u02d8': '\u0306',
  '\u02da': '\u030a',
  '\u02d9': '\u0307',
  '\u00af': '\u0304',
}

export const isAccent = (char: string) => char in ACCENTS

/** "¨" + "ı" → "ï"; `null` quando os dois não formam uma letra. */
export function composeAccent(accent: string, letter: string): string | null {
  const mark = ACCENTS[accent]
  if (!mark || !/^\p{L}$/u.test(letter)) return null
  const base = letter === 'ı' ? 'i' : letter === 'ȷ' ? 'j' : letter
  const composed = (base + mark).normalize('NFC')
  return Array.from(composed).length === 1 ? composed : null
}

/** Espaço de qualquer largura. */
export const isSpace = (text: string) => /^\s+$/.test(text)

/** Ligaduras viram letras; caracteres de controle e de largura zero saem. */
export function cleanGlyph(text: string): string {
  let clean = ''
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code < 32 || (code >= 0x7f && code < 0xa0) || code === 0x200b || code === 0xfeff || (code >= 0xfff0 && code <= 0xffff)) continue
    clean += LIGATURES[char] ?? char
  }
  return clean
}
