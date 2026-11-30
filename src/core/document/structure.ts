/**
 * PDF etiquetado (o Word, o Chrome e o Google Docs gravam assim): a árvore do documento diz que trechos formam
 * o mesmo parágrafo e quais são títulos. Serve de apoio à geometria, que continua mandando quando discorda.
 */
import type { Tags } from './paragraphs'

export interface PageTags extends Tags {
  /** Nível do título (1 a 6) do elemento; 0 quando não é título. */
  headingOf: (tag: string) => number
}

/** Nó da árvore como o pdf.js entrega: elemento com filhos ou trecho de conteúdo com identificador. */
interface TreeNode {
  role?: unknown
  type?: unknown
  id?: unknown
  children?: unknown
}

const BLOCK_ROLES = new Set(['P', 'H', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'Title', 'LI', 'Caption', 'TD', 'TH', 'TOCI', 'BlockQuote', 'Note'])

const headingLevel = (role: string): number => {
  if (role === 'H' || role === 'Title') return 1
  const level = /^H([1-6])$/.exec(role)?.[1]
  return level ? Number(level) : 0
}

/** Profundidade máxima: árvore malformada não pode travar a leitura. */
const MAX_DEPTH = 200

/** Etiquetas da página, ou `undefined` quando o PDF não as tem. `prefix` separa as de cada página. */
export function readTags(tree: unknown, prefix: string): PageTags | undefined {
  const blocks = new Map<string, string>()
  const headings = new Map<string, number>()
  let count = 0

  const visit = (value: unknown, block: string | undefined, depth: number): void => {
    if (typeof value !== 'object' || value === null || depth > MAX_DEPTH) return
    const node = value as TreeNode
    if (node.type === 'content' && typeof node.id === 'string') {
      const markId = /_(mc\d+)$/.exec(node.id)?.[1]
      if (markId && block !== undefined) blocks.set(markId, block)
      return
    }
    const role = typeof node.role === 'string' ? node.role : ''
    let own = block
    // O marcador e o texto de um item de lista são o mesmo parágrafo: vale o item.
    const insideItem = block?.endsWith(':LI') && role === 'P'
    if (BLOCK_ROLES.has(role) && !insideItem) {
      count += 1
      own = `${prefix}:${count}:${role}`
      const level = headingLevel(role)
      if (level > 0) headings.set(own, level)
    }
    if (Array.isArray(node.children)) for (const child of node.children) visit(child, own, depth + 1)
  }
  visit(tree, undefined, 0)
  if (blocks.size === 0) return undefined
  return { blockOf: (markId) => blocks.get(markId), headingOf: (tag) => headings.get(tag) ?? 0 }
}
