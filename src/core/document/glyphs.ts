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

const RTL_RANGE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE]|[\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u

/**
 * Uma forma só com várias letras da direita para a esquerda (a ligação "لا"): o PDF dá as letras dela na ordem
 * de leitura, mas a linha é montada na ordem da página e depois lida ao contrário (`bidi.ts`). Invertida
 * aqui, ela volta certa.
 */
export const inPageOrder = (text: string) => (text.length > 1 && RTL_RANGE.test(text) ? Array.from(text).reverse().join('') : text)

/** Espaço de qualquer largura. */
export const isSpace = (text: string) => /^\s+$/.test(text)

/** Marcas invisíveis de sentido da escrita: a ordem já é a da página, e elas atrapalhariam a leitura dela (`bidi.ts`). */
const isBidiControl = (code: number) => code === 0x061c || code === 0x200e || code === 0x200f || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)

/** Ligaduras viram letras; caracteres de controle e de largura zero saem. */
export function cleanGlyph(text: string): string {
  let clean = ''
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code < 32 || (code >= 0x7f && code < 0xa0) || code === 0x200b || code === 0xfeff || (code >= 0xfff0 && code <= 0xffff) || isBidiControl(code)) continue
    clean += LIGATURES[char] ?? char
  }
  return clean
}
