/**
 * XML que volta a ser escrito como era: prefixos, ordem, comentários e o que não conhecemos continuam iguais. O leitor
 * de `../xml.ts` serve para ler; este, para mudar uma parte do arquivo sem estragar o resto.
 */
import { decodeXml, encodeXml } from './text'

export interface Markup {
  /** Como está no arquivo, com o prefixo ("x14:cfRule"). */
  name: string
  /** Sem o prefixo ("cfRule"). */
  local: string
  /** Nome inteiro e valor como está escrito (com as entidades). */
  attrs: Array<[name: string, raw: string]>
  /** Elementos e, entre eles, o que está escrito (texto, comentários, CDATA), sem mudar nada. */
  children: Array<Markup | string>
}

export interface MarkupDocument {
  /** O que vem antes do elemento principal. */
  prolog: string
  root: Markup
}

export class MarkupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MarkupError'
  }
}

export const localName = (name: string): string => name.slice(name.indexOf(':') + 1)

const NAME = /[^\s/>=]+/y
const ATTRIBUTE = /\s*([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y
const TAG_END = /\s*(\/?)>/y
const MAX_DEPTH = 1000

/** Confere enquanto lê: elemento que não fecha, ou que fecha outro, é erro (é assim que o arquivo gerado é conferido). */
export function parseMarkup(source: string): MarkupDocument {
  const stack: Markup[] = []
  let root: Markup | null = null
  let prolog = ''
  let at = source.charCodeAt(0) === 0xfe_ff ? 1 : 0
  const write = (text: string) => {
    const current = stack.at(-1)
    if (current) current.children.push(text)
    else if (!root) prolog += text
  }
  const skipTo = (mark: string, from: number): number => {
    const end = source.indexOf(mark, from)
    if (end < 0) throw new MarkupError('XML incompleto')
    return end + mark.length
  }
  while (at < source.length) {
    const open = source.indexOf('<', at)
    if (open < 0) {
      write(source.slice(at))
      break
    }
    if (open > at) write(source.slice(at, open))
    const next = source[open + 1]
    if (next === '!' || next === '?') {
      const end = source.startsWith('<!--', open) ? skipTo('-->', open + 4) : source.startsWith('<![CDATA[', open) ? skipTo(']]>', open) : next === '?' ? skipTo('?>', open) : skipTo('>', open)
      write(source.slice(open, end))
      at = end
      continue
    }
    if (next === '/') {
      const end = skipTo('>', open)
      const closed = stack.pop()
      if (!closed || closed.name !== source.slice(open + 2, end - 1).trimEnd()) throw new MarkupError(`Fechamento inesperado em ${open}`)
      at = end
      continue
    }
    NAME.lastIndex = open + 1
    const name = NAME.exec(source)?.[0]
    if (!name) throw new MarkupError(`Elemento sem nome em ${open}`)
    const element: Markup = { name, local: localName(name), attrs: [], children: [] }
    at = open + 1 + name.length
    for (;;) {
      TAG_END.lastIndex = at
      const end = TAG_END.exec(source)
      if (end) {
        const parent = stack.at(-1)
        if (parent) parent.children.push(element)
        else if (root) throw new MarkupError('Mais de um elemento principal')
        else root = element
        if (end[1] === '') {
          if (stack.length > MAX_DEPTH) throw new MarkupError('XML profundo demais')
          stack.push(element)
        }
        at = TAG_END.lastIndex
        break
      }
      ATTRIBUTE.lastIndex = at
      const attribute = ATTRIBUTE.exec(source)
      if (!attribute) throw new MarkupError(`Atributo inválido em ${at}`)
      element.attrs.push([attribute[1] ?? '', attribute[2] ?? (attribute[3] ?? '').replaceAll('"', '&quot;')])
      at = ATTRIBUTE.lastIndex
    }
  }
  if (!root || stack.length > 0) throw new MarkupError('XML incompleto')
  return { prolog, root }
}

/** Escrito em pedaços, sem recursão que cresça com o arquivo: só com a profundidade. */
function writeInto(node: Markup, out: string[]): void {
  out.push('<', node.name)
  for (const [name, raw] of node.attrs) out.push(' ', name, '="', raw, '"')
  if (node.children.length === 0) {
    out.push('/>')
    return
  }
  out.push('>')
  for (const item of node.children) {
    if (typeof item === 'string') out.push(item)
    else writeInto(item, out)
  }
  out.push('</', node.name, '>')
}

export function markupText(node: Markup): string {
  const out: string[] = []
  writeInto(node, out)
  return out.join('')
}

export const writeMarkup = ({ prolog, root }: MarkupDocument): string => prolog + markupText(root)

/* Consultas, sempre pelo nome sem prefixo */

const isElement = (item: Markup | string): item is Markup => typeof item !== 'string'

export const elements = (node: Markup | undefined, local?: string): Markup[] => (node?.children ?? []).filter(isElement).filter((item) => local === undefined || item.local === local)

export const element = (node: Markup | undefined, local: string): Markup | undefined => node?.children.find((item): item is Markup => isElement(item) && item.local === local)

/** O valor de um atributo, sem as entidades. Com prefixo no pedido ("r:id"), só o com prefixo serve. */
export function attribute(node: Markup | undefined, name: string): string | undefined {
  const found = node?.attrs.find(([own]) => own === name) ?? (name.includes(':') ? node?.attrs.find(([own]) => own.includes(':') && localName(own) === localName(name)) : undefined)
  return found && decodeXml(found[1])
}

export function setAttribute(node: Markup, name: string, value: string | null): void {
  const at = node.attrs.findIndex(([own]) => own === name)
  if (value === null) {
    if (at >= 0) node.attrs.splice(at, 1)
  } else if (at >= 0) node.attrs[at] = [name, encodeXml(value)]
  else node.attrs.push([name, encodeXml(value)])
}

/** O texto direto do elemento. */
export const contentOf = (node: Markup | undefined): string =>
  (node?.children ?? [])
    .filter((item) => typeof item === 'string')
    .map((item) => (item.startsWith('<![CDATA[') ? item.slice(9, -3) : item.startsWith('<') ? '' : decodeXml(item)))
    .join('')

export const setContent = (node: Markup, text: string): void => {
  node.children = [encodeXml(text)]
}

/** Todos os elementos de dentro, do primeiro ao último. Quem visita pode mudar os filhos do elemento que recebeu. */
export function walk(node: Markup, visit: (item: Markup, parent: Markup) => void): void {
  for (const item of elements(node)) {
    visit(item, node)
    walk(item, visit)
  }
}

export const remove = (parent: Markup, item: Markup): void => {
  parent.children = parent.children.filter((other) => other !== item)
}
