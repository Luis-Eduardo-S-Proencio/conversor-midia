/** Mudanças no pacote: escrever uma parte, tirar outra e manter as ligações e os tipos em ordem. */
import { attribute, elements, parseMarkup, remove, writeMarkup, type MarkupDocument } from './markup'
import { resolvePath } from '../package'
import type { Parts } from './workbook'

const encoder = new TextEncoder()

/** Sempre em UTF-8, dizendo que é. */
export const encodePart = (text: string): Uint8Array => encoder.encode(text.slice(0, 200).replace(/(<\?xml[^>]*encoding=)(["'])[^"']*\2/, '$1$2UTF-8$2') + text.slice(200))

export const writePart = (document: MarkupDocument): Uint8Array => encodePart(writeMarkup(document))

const relationsPath = (path: string): string => {
  const slash = path.lastIndexOf('/')
  return `${path.slice(0, slash + 1)}_rels/${path.slice(slash + 1)}.rels`
}

const decoder = new TextDecoder()

/** Tira partes do pacote, com as ligações que levam a elas e o tipo de cada uma. */
export function dropParts(parts: Parts, gone: ReadonlySet<string>): void {
  if (gone.size === 0) return
  for (const path of gone) {
    delete parts[path]
    delete parts[relationsPath(path)]
  }
  const types = parts['[Content_Types].xml']
  if (types) {
    const document = parseMarkup(decoder.decode(types))
    for (const node of elements(document.root, 'Override')) if (gone.has((attribute(node, 'PartName') ?? '').replace(/^\//, ''))) remove(document.root, node)
    parts['[Content_Types].xml'] = writePart(document)
  }
  for (const [path, bytes] of Object.entries(parts)) {
    if (!path.endsWith('.rels')) continue
    const source = decoder.decode(bytes)
    const document = parseMarkup(source)
    const owner = path.replace(/_rels\/([^/]*)\.rels$/, '$1')
    let changed = false
    for (const node of elements(document.root, 'Relationship')) {
      if (attribute(node, 'TargetMode') === 'External' || !gone.has(resolvePath(owner, attribute(node, 'Target') ?? ''))) continue
      remove(document.root, node)
      changed = true
    }
    if (changed) parts[path] = writePart(document)
  }
}
