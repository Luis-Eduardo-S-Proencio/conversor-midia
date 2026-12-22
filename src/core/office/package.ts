/** Partes de um arquivo do Office com as relações delas: quem cita quem dentro do pacote. */
import type { PartReader } from './docx-read'
import { parseXml, type XmlNode } from './xml'

export interface Part {
  path: string
  root: XmlNode
  /** Pelo identificador (`rId1`) e, para achar sem ele, pelo tipo (`type:slideLayout`). */
  relations: Map<string, string>
}

/** Caminho citado por uma parte, a partir da pasta dela. */
export function resolvePath(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1)
  const stack = base.split('/').slice(0, -1)
  for (const piece of target.split('/')) {
    if (piece === '..') stack.pop()
    else if (piece !== '.') stack.push(piece)
  }
  return stack.join('/')
}

export function openPart(read: PartReader, path: string): Part | null {
  const source = read(path)
  if (source === null) return null
  const slash = path.lastIndexOf('/')
  const rels = read(`${path.slice(0, slash)}/_rels/${path.slice(slash + 1)}.rels`)
  const relations = new Map<string, string>()
  for (const node of rels === null ? [] : parseXml(rels).children) {
    if (node.attrs.TargetMode === 'External') continue
    const target = resolvePath(path, node.attrs.Target ?? '')
    relations.set(node.attrs.Id ?? '', target)
    relations.set(`type:${(node.attrs.Type ?? '').split('/').at(-1)}`, target)
  }
  return { path, root: parseXml(source), relations }
}
