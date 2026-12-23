/** Texto do XML do Excel: entidades, espaços nas pontas e os caracteres que ele escreve como "_x000D_". */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export function decodeXml(text: string): string {
  if (!text.includes('&')) return text
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, entity: string) => {
    if (!entity.startsWith('#')) return ENTITIES[entity] ?? whole
    const code = entity[1] === 'x' || entity[1] === 'X' ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1))
    return code > 0 && code <= 0x10_ffff ? String.fromCodePoint(code) : ''
  })
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }

export const encodeXml = (text: string): string => (/[&<>"]/.test(text) ? text.replace(/[&<>"]/g, (char) => ESCAPES[char] ?? char) : text)

/** "_x000D_" é como o Excel guarda um caractere que o XML não aceita. */
const unescapeControls = (text: string): string => (text.includes('_x') ? text.replace(/_x([0-9a-f]{4})_/gi, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16))) : text)

const PHONETIC = /<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g
const PIECE = /<(?:\w+:)?t(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g

/** O texto que se lê num `<si>` ou `<is>`: todos os trechos, sem a pronúncia (japonês). */
export function plainText(inner: string): string {
  const source = inner.includes('rPh') ? inner.replace(PHONETIC, '') : inner
  let text = ''
  for (const match of source.matchAll(PIECE)) text += decodeXml(match[1] ?? '')
  return unescapeControls(text)
}

/** O valor de texto de uma fórmula (`t="str"`). */
export const formulaText = (raw: string): string => unescapeControls(decodeXml(raw))
