/**
 * Leitor de XML para os arquivos do Office (o `DOMParser` não existe dentro de Worker). Sem entidades externas
 * nem DTD: o que o arquivo declarar é ignorado. Os prefixos saem dos nomes ("w:p" vira "p").
 */

export interface XmlNode {
  name: string
  attrs: Readonly<Record<string, string>>
  children: XmlNode[]
  /** Texto direto do elemento. */
  text: string
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function decode(text: string): string {
  if (!text.includes('&')) return text
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, entity: string) => {
    if (!entity.startsWith('#')) return ENTITIES[entity] ?? whole
    const code = entity[1] === 'x' || entity[1] === 'X' ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1))
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })
}

const local = (name: string) => name.slice(name.indexOf(':') + 1)

const ATTRIBUTE = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

function attributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (const match of source.matchAll(ATTRIBUTE)) {
    const name = match[1] ?? ''
    const value = decode(match[2] ?? match[3] ?? '')
    // "r:id" e "id" podem conviver no mesmo elemento: o com prefixo fica também com o nome inteiro.
    if (name.includes(':')) attrs[name] = value
    const short = local(name)
    if (!(short in attrs) || !name.includes(':')) attrs[short] = value
  }
  return attrs
}

/** Até aqui de profundidade: um XML armado para estourar a pilha é recusado. */
const MAX_DEPTH = 400

export function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: '', attrs: {}, children: [], text: '' }
  const stack: XmlNode[] = [root]
  let at = 0
  while (at < source.length) {
    const open = source.indexOf('<', at)
    const current = stack.at(-1) ?? root
    if (open < 0) break
    if (open > at) current.text += decode(source.slice(at, open))
    if (source.startsWith('<!--', open)) {
      const end = source.indexOf('-->', open)
      at = end < 0 ? source.length : end + 3
      continue
    }
    if (source.startsWith('<![CDATA[', open)) {
      const end = source.indexOf(']]>', open)
      current.text += source.slice(open + 9, end < 0 ? source.length : end)
      at = end < 0 ? source.length : end + 3
      continue
    }
    const close = source.indexOf('>', open)
    if (close < 0) break
    at = close + 1
    const first = source[open + 1]
    if (first === '?' || first === '!') continue
    if (first === '/') {
      if (stack.length > 1) stack.pop()
      continue
    }
    const selfClosing = source[close - 1] === '/'
    const body = source.slice(open + 1, selfClosing ? close - 1 : close)
    const space = body.search(/\s/)
    const node: XmlNode = { name: local(space < 0 ? body : body.slice(0, space)), attrs: space < 0 ? {} : attributes(body.slice(space)), children: [], text: '' }
    current.children.push(node)
    if (!selfClosing) {
      if (stack.length > MAX_DEPTH) throw new Error('XML profundo demais')
      stack.push(node)
    }
  }
  return root.children[0] ?? root
}

export const child = (node: XmlNode | undefined, name: string): XmlNode | undefined => node?.children.find((item) => item.name === name)
export const childrenOf = (node: XmlNode | undefined, name: string): XmlNode[] => node?.children.filter((item) => item.name === name) ?? []

/** Caminho de elementos: `at(node, 'pPr', 'spacing')`. */
export const at = (node: XmlNode | undefined, ...path: string[]): XmlNode | undefined => path.reduce<XmlNode | undefined>((current, name) => child(current, name), node)

/** O primeiro com este nome, em qualquer profundidade. */
export function find(node: XmlNode | undefined, name: string): XmlNode | undefined {
  if (!node) return undefined
  for (const item of node.children) {
    if (item.name === name) return item
    const inner = find(item, name)
    if (inner) return inner
  }
  return undefined
}

export const num = (value: string | undefined): number | undefined => {
  if (value === undefined || value === '') return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

/** Ligado por padrão quando o elemento existe ("<w:b/>"); desligado com "0", "false" ou "none". */
export const flag = (node: XmlNode | undefined): boolean | undefined => (node === undefined ? undefined : !/^(0|false|off|none)$/i.test(node.attrs.val ?? '1'))
