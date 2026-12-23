/**
 * Um PDF novo com páginas de outros, na ordem pedida, levando o que está em volta delas: título e autor, marcadores,
 * links internos, campos de formulário, camadas, numeração própria, anexos e a marcação de acessibilidade.
 *
 * A cópia da biblioteca (`copyPages`) segue toda referência: a página ligada por um link ia junto, escondida no
 * arquivo, e o link apontava para ela, não para a página do documento. Aqui só entra o que as páginas pedidas usam, e
 * o que aponta para uma página que não ficou sai. O conteúdo das páginas não é tocado: os mesmos bytes.
 */
import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFPage,
  PDFPageLeaf,
  PDFPageTree,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  degrees,
  type PDFContext,
  type PDFObject,
} from '@cantoo/pdf-lib'
import type { PageRef } from '../../core/pdf/edit'
import type { Loss } from '../../core/pdf/losses'

const N = (name: string) => PDFName.of(name)
const A4: [number, number] = [595.28, 841.89]
/** Um arquivo armado para nunca acabar (árvores que se repetem ou descem sem fim) para aqui. */
const MAX_DEPTH = 200

const dictOf = (context: PDFContext, value: PDFObject | undefined): PDFDict | null => {
  const found = context.lookup(value)
  return found instanceof PDFDict ? found : null
}
const arrayOf = (context: PDFContext, value: PDFObject | undefined): PDFArray | null => {
  const found = context.lookup(value)
  return found instanceof PDFArray ? found : null
}
const numberOf = (context: PDFContext, value: PDFObject | undefined): number | null => {
  const found = context.lookup(value)
  return found instanceof PDFNumber ? found.asNumber() : null
}
const textOf = (context: PDFContext, value: PDFObject | undefined): string | null => {
  const found = context.lookup(value)
  if (found instanceof PDFString || found instanceof PDFHexString) return found.decodeText()
  return found instanceof PDFName ? found.decodeText() : null
}
const itemsOf = (context: PDFContext, value: PDFObject | undefined): PDFObject[] => arrayOf(context, value)?.asArray() ?? []

/** As folhas de uma árvore de nomes ou de números do PDF, na ordem. */
function treeEntries(context: PDFContext, root: PDFObject | undefined, leaf: 'Names' | 'Nums'): Array<[PDFObject, PDFObject]> {
  const found: Array<[PDFObject, PDFObject]> = []
  const seen = new Set<PDFDict>()
  const visit = (value: PDFObject | undefined, depth: number) => {
    const node = dictOf(context, value)
    if (!node || seen.has(node) || depth > MAX_DEPTH) return
    seen.add(node)
    const list = itemsOf(context, node.get(N(leaf)))
    for (let index = 0; index + 1 < list.length; index += 2) {
      const key = context.lookup(list[index])
      const item = list[index + 1]
      if (key && item) found.push([key, item])
    }
    for (const kid of itemsOf(context, node.get(N('Kids')))) visit(kid, depth + 1)
  }
  visit(root, 0)
  return found
}

/** Um dos PDFs de origem: as páginas dele, os destinos com nome e a cópia dos objetos para o PDF novo. */
class Source {
  private readonly target: PDFContext
  readonly context: PDFContext
  readonly catalog: PDFDict
  readonly pages: PDFPage[]
  private readonly named = new Map<string, PDFObject>()
  /** Cada objeto da origem e o que ele virou: uma cópia só, por mais que seja citado. */
  readonly copied = new Map<PDFObject, PDFObject>()
  private readonly queue: Array<[PDFRef, PDFRef]> = []
  /** As páginas pedidas: a referência na origem e a da (primeira) cópia. */
  readonly kept = new Map<PDFRef, PDFRef>()
  private readonly structOffset: number

  constructor(doc: PDFDocument, target: PDFContext, wanted: ReadonlySet<number>, structOffset: number) {
    this.target = target
    this.context = doc.context
    this.catalog = doc.catalog
    this.pages = doc.getPages()
    this.structOffset = structOffset
    for (const [index, page] of this.pages.entries()) {
      if (wanted.has(index)) {
        const ref = target.nextRef()
        this.kept.set(page.ref, ref)
        this.copied.set(page.ref, ref)
        continue
      }
      this.copied.set(page.ref, PDFNull)
      // O que está sobre uma página que não ficou (campos, comentários) não vem por um caminho lateral.
      for (const annotation of itemsOf(this.context, page.node.get(N('Annots')))) if (annotation instanceof PDFRef) this.copied.set(annotation, PDFNull)
    }
    const names = dictOf(this.context, this.catalog.get(N('Names')))
    for (const [key, value] of treeEntries(this.context, names?.get(N('Dests')), 'Names')) {
      const name = textOf(this.context, key)
      if (name !== null) this.named.set(name, value)
    }
    for (const [key, value] of dictOf(this.context, this.catalog.get(N('Dests')))?.entries() ?? []) this.named.set(key.decodeText(), value)
  }

  /** Copia um objeto e enfileira o que ele cita; `drain` termina. Nada de recursão entre referências: listas longas estouravam a pilha. */
  copy(object: PDFObject): PDFObject {
    if (object instanceof PDFRef) {
      const known = this.copied.get(object)
      if (known) return known
      const value = this.context.lookup(object)
      // Páginas soltas e a árvore de páginas da origem não entram.
      if (value === undefined || value === PDFNull || value instanceof PDFPageLeaf || value instanceof PDFPageTree) {
        this.copied.set(object, PDFNull)
        return PDFNull
      }
      const ref = this.target.nextRef()
      this.copied.set(object, ref)
      this.queue.push([object, ref])
      return ref
    }
    if (object instanceof PDFStream) return this.copyStream(object)
    if (object instanceof PDFPageLeaf || object instanceof PDFPageTree) return PDFNull
    if (object instanceof PDFDict) return this.copyDict(object)
    if (object instanceof PDFArray) {
      const array = PDFArray.withContext(this.target)
      for (const item of object.asArray()) array.push(this.copy(item))
      return array
    }
    return object.clone(this.target)
  }

  copyDict(object: PDFDict, skip: readonly string[] = []): PDFDict {
    const dict = PDFDict.withContext(this.target)
    this.copyEntries(object, dict, skip)
    return dict
  }

  copyEntries(from: PDFDict, to: PDFDict, skip: readonly string[] = []): void {
    for (const [key, value] of from.entries()) {
      const name = key.decodeText()
      if (skip.includes(name)) continue
      // As posições na árvore da marcação são de cada arquivo: somadas, não se confundem.
      if ((name === 'StructParent' || name === 'StructParents') && value instanceof PDFNumber) to.set(key, PDFNumber.of(value.asNumber() + this.structOffset))
      else to.set(key, this.copy(value))
    }
  }

  private copyStream(stream: PDFStream): PDFStream {
    // Os bytes são os mesmos (ninguém os muda no lugar): sem cópia, um PDF grande não ocupa o dobro.
    const copy = stream instanceof PDFRawStream ? PDFRawStream.of(PDFDict.withContext(this.target), stream.getContents()) : stream.clone(this.target)
    this.copyEntries(stream.dict, copy.dict)
    return copy
  }

  drain(): void {
    for (let next = this.queue.pop(); next; next = this.queue.pop()) {
      const [from, to] = next
      // Já montado de outro jeito (um link, com o destino escrito por extenso).
      if (this.target.lookup(to)) continue
      const value = this.context.lookup(from)
      this.target.assign(to, value ? this.copy(value) : PDFNull)
    }
  }

  /** O destino escrito por extenso (página e posição), qualquer que seja a forma; `null` se não é um destino. */
  destination(value: PDFObject | undefined, depth = 0): PDFArray | null {
    const found = this.context.lookup(value)
    if (found instanceof PDFArray) return found
    if (depth > 4) return null
    if (found instanceof PDFDict) return this.destination(found.get(N('D')), depth + 1)
    const name = textOf(this.context, found)
    return name === null ? null : this.destination(this.named.get(name), depth + 1)
  }

  /** O destino no PDF novo; `null` quando a página não ficou. */
  copyDestination(value: PDFObject | undefined): PDFArray | null {
    const destination = this.destination(value)
    const [page, ...view] = destination?.asArray() ?? []
    const ref = page instanceof PDFRef ? page : page instanceof PDFNumber ? this.pages[page.asNumber()]?.ref : undefined
    const kept = ref && this.kept.get(ref)
    if (!kept) return null
    const array = PDFArray.withContext(this.target)
    array.push(kept)
    for (const item of view) array.push(this.copy(item))
    return array
  }

  /** Destinos com nome cujas páginas ficaram. */
  keptNames(): Array<[string, PDFArray]> {
    return [...this.named].flatMap(([name, value]) => {
      const destination = this.copyDestination(value)
      return destination ? [[name, destination] as [string, PDFArray]] : []
    })
  }
}

/** Uma ação "ir para" de dentro do próprio documento. */
const isInternal = (action: PDFDict | null) => action?.get(N('S')) === N('GoTo')

class Composer {
  readonly lost = new Set<Loss>()
  private readonly doc: PDFDocument
  private readonly target: PDFContext
  private readonly sources: readonly Source[]
  private readonly fields: PDFArray
  private readonly fieldNames = new Set<string>()

  constructor(doc: PDFDocument, sources: readonly Source[]) {
    this.doc = doc
    this.target = doc.context
    this.sources = sources
    this.fields = PDFArray.withContext(doc.context)
  }

  /* Páginas */

  page(source: Source, index: number): PDFPage | null {
    const original = source.pages[index]
    const ref = original && source.kept.get(original.ref)
    if (!original || !ref) return null
    const leaf = PDFPageLeaf.fromMapWithContext(new Map(), this.target)
    // "B" liga a página aos artigos do documento de origem, que não vêm.
    source.copyEntries(original.node, leaf, ['Parent', 'Annots', 'B', ...PDFPageLeaf.InheritableEntries])
    for (const name of PDFPageLeaf.InheritableEntries) {
      const value = original.node.getInheritableAttribute(N(name))
      if (value) leaf.set(N(name), source.copy(value))
    }
    const annotations = this.annotations(source, original.node)
    if (annotations) leaf.set(N('Annots'), annotations)
    this.target.assign(ref, leaf)
    return PDFPage.of(leaf, ref, this.doc)
  }

  private annotations(source: Source, page: PDFPageLeaf): PDFArray | null {
    const list = itemsOf(source.context, page.get(N('Annots')))
    if (list.length === 0) return null
    const kept = PDFArray.withContext(this.target)
    for (const item of list) {
      const annotation = dictOf(source.context, item)
      if (!annotation) continue
      const action = dictOf(source.context, annotation.get(N('A')))
      const isLink = annotation.lookup(N('Subtype')) === N('Link')
      const direct = annotation.get(N('Dest'))
      if (isLink && (direct || isInternal(action))) {
        const destination = source.copyDestination(direct ?? action?.get(N('D')))
        if (!destination) {
          // Ligava a uma página que não está neste PDF.
          this.lost.add('links')
          if (item instanceof PDFRef) source.copied.set(item, PDFNull)
          continue
        }
        const link = source.copyDict(annotation, ['A', 'Dest'])
        link.set(N('Dest'), destination)
        const known = item instanceof PDFRef ? source.copied.get(item) : undefined
        const ref = known instanceof PDFRef ? known : this.target.nextRef()
        if (item instanceof PDFRef) source.copied.set(item, ref)
        this.target.assign(ref, link)
        kept.push(ref)
        continue
      }
      const copy = source.copy(item)
      if (copy !== PDFNull) kept.push(copy instanceof PDFRef ? copy : this.target.register(copy))
    }
    return kept
  }

  /**
   * Página repetida: outro objeto, com o mesmo conteúdo e listas próprias. Sem elas, o que se desenha ou se comenta em
   * uma cópia apareceria nas duas. Os campos da cópia ganham nome próprio: preencher um não preenche o outro.
   */
  repeat(first: PDFPage, rotation: number): PDFPage {
    const leaf = first.node.clone(this.target)
    const ref = this.target.register(leaf)
    const contents = arrayOf(this.target, first.node.get(N('Contents')))
    if (contents) leaf.set(N('Contents'), contents.clone(this.target))
    // A marcação de acessibilidade aponta para a primeira.
    leaf.delete(N('StructParents'))
    leaf.delete(N('Parent'))
    const originals = itemsOf(this.target, first.node.get(N('Annots')))
    if (originals.length > 0) {
      const renewed = new Map<PDFObject, PDFRef>()
      for (const item of originals) if (item instanceof PDFRef) renewed.set(item, this.target.nextRef())
      const list = PDFArray.withContext(this.target)
      const widgets: Array<[PDFRef, PDFDict]> = []
      for (const [from, to] of renewed) {
        const original = dictOf(this.target, from)
        if (!original) continue
        const copy = PDFDict.fromMapWithContext(new Map(original.entries()), this.target)
        copy.delete(N('StructParent'))
        if (copy.has(N('P'))) copy.set(N('P'), ref)
        for (const key of ['Popup', 'IRT']) {
          const other = renewed.get(copy.get(N(key)) as PDFObject)
          if (other) copy.set(N(key), other)
        }
        const isWidget = copy.lookup(N('Subtype')) === N('Widget')
        if (!isWidget) {
          const parent = renewed.get(copy.get(N('Parent')) as PDFObject)
          if (parent) copy.set(N('Parent'), parent)
        } else widgets.push([to, copy])
        this.target.assign(to, copy)
        list.push(to)
      }
      leaf.set(N('Annots'), list)
      this.repeatFields(widgets)
    }
    const page = PDFPage.of(leaf, ref, this.doc)
    page.setRotation(degrees(rotation))
    return page
  }

  /** Os campos de uma página repetida, cada um com o que herdava e um nome novo. */
  private repeatFields(widgets: ReadonlyArray<[PDFRef, PDFDict]>): void {
    const groups = new Map<PDFDict, Array<[PDFRef, PDFDict]>>()
    for (const [ref, widget] of widgets) {
      const parent = dictOf(this.target, widget.get(N('Parent')))
      const owner = widget.has(N('T')) || !parent ? widget : parent
      groups.set(owner, [...(groups.get(owner) ?? []), [ref, widget]])
    }
    for (const [owner, members] of groups) {
      const path: string[] = []
      const inherited = new Map<PDFName, PDFObject>()
      let node: PDFDict | null = owner
      for (let depth = 0; node && depth < MAX_DEPTH; depth += 1) {
        const partial = textOf(this.target, node.get(N('T')))
        if (partial) path.unshift(partial)
        for (const [key, value] of node.entries()) if (/^(FT|Ff|V|DV|DA|Q|MaxLen|Opt|TU|TM|DS|RV|I|TI|AA)$/.test(key.decodeText()) && !inherited.has(key)) inherited.set(key, value)
        node = dictOf(this.target, node.get(N('Parent')))
      }
      if (inherited.get(N('FT')) === undefined) continue
      const name = this.uniqueName(path.join('_').replaceAll('.', '_') || 'campo')
      const [single] = members
      const field = members.length === 1 && single && owner === single[1] ? single[1] : PDFDict.withContext(this.target)
      for (const [key, value] of inherited) if (!field.has(key)) field.set(key, value)
      field.set(N('T'), PDFHexString.fromText(name))
      field.delete(N('Parent'))
      if (single && field === single[1]) this.fields.push(single[0])
      else {
        const ref = this.target.register(field)
        const kids = PDFArray.withContext(this.target)
        for (const [widgetRef, widget] of members) {
          widget.set(N('Parent'), ref)
          kids.push(widgetRef)
        }
        field.set(N('Kids'), kids)
        this.fields.push(ref)
      }
    }
  }

  /* Formulário */

  private uniqueName(name: string): string {
    let unique = name
    for (let copy = 2; this.fieldNames.has(unique); copy += 1) unique = `${name} (${copy})`
    this.fieldNames.add(unique)
    return unique
  }

  /** O campo sem o que ficou em outras páginas; falso quando não sobrou nada dele. */
  private pruneField(ref: PDFObject, depth: number, seen: Set<PDFDict>): boolean {
    const field = dictOf(this.target, ref)
    if (!field || seen.has(field) || depth > MAX_DEPTH) return false
    seen.add(field)
    const kids = arrayOf(this.target, field.get(N('Kids')))
    if (!kids) return true
    const kept = PDFArray.withContext(this.target)
    for (const kid of kids.asArray()) if (this.pruneField(kid, depth + 1, seen)) kept.push(kid)
    if (kept.size() === 0) return false
    field.set(N('Kids'), kept)
    return true
  }

  /** Os campos de cada PDF num formulário só. Nomes repetidos em arquivos diferentes não se misturam. */
  forms(): void {
    let form: PDFDict | null = null
    const calculated = PDFArray.withContext(this.target)
    for (const source of this.sources) {
      const original = dictOf(source.context, source.catalog.get(N('AcroForm')))
      if (!original) continue
      const copy = source.copyDict(original, ['Fields', 'XFA', 'CO', 'SigFlags'])
      const roots = itemsOf(source.context, original.get(N('Fields'))).map((field) => source.copy(field))
      source.drain()
      const kept = roots.filter((root) => root !== PDFNull && this.pruneField(root, 0, new Set()))
      if (kept.length === 0) continue
      // Só entre arquivos: dois campos de mesmo nome no mesmo PDF são o mesmo campo, de propósito.
      const before = new Set(this.fieldNames)
      for (const root of kept) {
        const field = dictOf(this.target, root)
        const name = field && textOf(this.target, field.get(N('T')))
        if (field && name !== null) {
          if (before.has(name)) field.set(N('T'), PDFHexString.fromText(this.uniqueName(name)))
          else this.fieldNames.add(name)
        }
        this.fields.push(root)
      }
      for (const item of itemsOf(source.context, original.get(N('CO')))) {
        const field = source.copy(item)
        if (field !== PDFNull) calculated.push(field)
      }
      source.drain()
      if (form) mergeResources(this.target, form, copy)
      else form = copy
    }
    if (!form) return
    form.set(N('Fields'), this.fields)
    if (calculated.size() > 0) form.set(N('CO'), calculated)
    this.doc.catalog.set(N('AcroForm'), this.target.register(form))
  }

  /* Marcadores */

  outlines(): void {
    interface Entry {
      dict: PDFDict
      children: Entry[]
      open: boolean
    }
    const read = (source: Source, first: PDFObject | undefined, depth: number, seen: Set<PDFDict>): Entry[] => {
      const entries: Entry[] = []
      for (let item = dictOf(source.context, first); item && !seen.has(item) && depth < MAX_DEPTH; item = dictOf(source.context, item.get(N('Next')))) {
        seen.add(item)
        const children = read(source, item.get(N('First')), depth + 1, seen)
        const action = dictOf(source.context, item.get(N('A')))
        const internal = item.get(N('Dest')) ?? (isInternal(action) ? action?.get(N('D')) : undefined)
        const destination = internal ? source.copyDestination(internal) : null
        // Um marcador que ia para uma página que saiu só fica se tem outros dentro.
        if (!destination && children.length === 0 && (internal || !action)) continue
        const dict = source.copyDict(item, ['Parent', 'Prev', 'Next', 'First', 'Last', 'Count', 'SE', 'Dest', ...(internal ? ['A'] : [])])
        if (destination) dict.set(N('Dest'), destination)
        entries.push({ dict, children, open: (numberOf(source.context, item.get(N('Count'))) ?? 0) >= 0 })
      }
      return entries
    }
    const roots = this.sources.flatMap((source) => read(source, dictOf(source.context, source.catalog.get(N('Outlines')))?.get(N('First')), 0, new Set()))
    if (roots.length === 0) return
    /** Liga os irmãos e devolve quantos aparecem com tudo como está aberto. */
    const link = (parent: PDFDict, parentRef: PDFRef, entries: readonly Entry[]): number => {
      const refs = entries.map((entry) => this.target.register(entry.dict))
      let visible = 0
      for (const [index, { dict, children, open }] of entries.entries()) {
        const ref = refs[index]
        if (!ref) continue
        dict.set(N('Parent'), parentRef)
        const [previous, next] = [refs[index - 1], refs[index + 1]]
        if (previous) dict.set(N('Prev'), previous)
        if (next) dict.set(N('Next'), next)
        visible += 1
        if (children.length > 0) {
          const inside = link(dict, ref, children)
          dict.set(N('Count'), PDFNumber.of(open ? inside : -inside))
          if (open) visible += inside
        }
      }
      const [first, last] = [refs[0], refs.at(-1)]
      if (first) parent.set(N('First'), first)
      if (last) parent.set(N('Last'), last)
      return visible
    }
    const root = PDFDict.withContext(this.target)
    root.set(N('Type'), N('Outlines'))
    const ref = this.target.register(root)
    root.set(N('Count'), PDFNumber.of(link(root, ref, roots)))
    this.doc.catalog.set(N('Outlines'), ref)
  }

  /* Nomes, anexos e numeração */

  names(attachments: boolean): void {
    const merged: Record<'Dests' | 'EmbeddedFiles' | 'JavaScript', Map<string, PDFObject>> = { Dests: new Map(), EmbeddedFiles: new Map(), JavaScript: new Map() }
    for (const source of this.sources) {
      for (const [name, destination] of source.keptNames()) if (!merged.Dests.has(name)) merged.Dests.set(name, destination)
      const names = dictOf(source.context, source.catalog.get(N('Names')))
      for (const kind of ['EmbeddedFiles', 'JavaScript'] as const) {
        const entries = treeEntries(source.context, names?.get(N(kind)), 'Names')
        if (kind === 'EmbeddedFiles' && !attachments) {
          if (entries.length > 0) this.lost.add('attachments')
          continue
        }
        for (const [key, value] of entries) {
          const name = textOf(source.context, key) ?? ''
          let unique = name
          for (let copy = 2; merged[kind].has(unique); copy += 1) unique = `${name} (${copy})`
          merged[kind].set(unique, source.copy(value))
        }
      }
    }
    const names = PDFDict.withContext(this.target)
    for (const [kind, entries] of Object.entries(merged)) if (entries.size > 0) names.set(N(kind), this.target.register(nameTree(this.target, entries)))
    if (names.keys().length > 0) this.doc.catalog.set(N('Names'), this.target.register(names))
  }

  /** A numeração própria do documento (i, ii, 1, 2...), cada página com a dela. */
  labels(refs: readonly PageRef[]): void {
    const labels = this.sources.map((source) => pageLabels(source))
    if (labels.every((list) => list === null)) return
    const nums = PDFArray.withContext(this.target)
    let expected = ''
    for (const [position, ref] of refs.entries()) {
      const label = ref.page < 0 ? { style: null, prefix: '', number: 1 } : (labels[ref.file]?.[ref.page] ?? { style: 'D', prefix: '', number: ref.page + 1 })
      const kind = `${label.style ?? ''}/${label.prefix}`
      if (`${kind}/${label.number}` !== expected) {
        const dict = PDFDict.withContext(this.target)
        if (label.style) dict.set(N('S'), N(label.style))
        if (label.prefix !== '') dict.set(N('P'), PDFHexString.fromText(label.prefix))
        if (label.number !== 1) dict.set(N('St'), PDFNumber.of(label.number))
        nums.push(PDFNumber.of(position))
        nums.push(dict)
      }
      expected = `${kind}/${label.number + 1}`
    }
    const tree = PDFDict.withContext(this.target)
    tree.set(N('Nums'), nums)
    this.doc.catalog.set(N('PageLabels'), this.target.register(tree))
  }

  /* Camadas */

  layers(): void {
    const withLayers = this.sources.flatMap((source) => {
      const properties = dictOf(source.context, source.catalog.get(N('OCProperties')))
      return properties ? [{ source, properties }] : []
    })
    const [first] = withLayers
    if (!first) return
    if (withLayers.length === 1) {
      this.doc.catalog.set(N('OCProperties'), this.target.register(first.source.copyDict(first.properties)))
      return
    }
    const groups = PDFArray.withContext(this.target)
    const lists: Record<string, PDFArray> = Object.fromEntries(['ON', 'OFF', 'Order', 'Locked', 'RBGroups', 'AS'].map((key) => [key, PDFArray.withContext(this.target)]))
    for (const { source, properties } of withLayers) {
      const all = itemsOf(source.context, properties.get(N('OCGs')))
      for (const group of all) groups.push(source.copy(group))
      const config = dictOf(source.context, properties.get(N('D')))
      if (!config) continue
      const on = itemsOf(source.context, config.get(N('ON')))
      // "Todas desligadas, menos estas" vira a lista das desligadas: a regra geral é uma só para o PDF inteiro.
      if (config.lookup(N('BaseState')) === N('OFF')) for (const group of all) if (!on.includes(group)) lists.OFF?.push(source.copy(group))
      for (const [key, list] of Object.entries(lists)) for (const item of itemsOf(source.context, config.get(N(key)))) list.push(source.copy(item))
    }
    const config = PDFDict.withContext(this.target)
    for (const [key, list] of Object.entries(lists)) if (list.size() > 0) config.set(N(key), list)
    const properties = PDFDict.withContext(this.target)
    properties.set(N('OCGs'), groups)
    properties.set(N('D'), config)
    this.doc.catalog.set(N('OCProperties'), this.target.register(properties))
  }

  /* Marcação de acessibilidade (o PDF "com tags"): a ordem de leitura e o que cada trecho é, para leitores de tela. */

  structure(offsets: readonly number[]): void {
    const tagged = this.sources.map((source) => dictOf(source.context, source.catalog.get(N('StructTreeRoot'))))
    if (tagged.every((root) => root === null)) return
    // Com partes sem marcação, o leitor de tela pularia essas páginas: melhor nenhuma.
    if (tagged.some((root) => root === null)) {
      this.lost.add('tags')
      return
    }
    const root = PDFDict.withContext(this.target)
    const rootRef = this.target.nextRef()
    root.set(N('Type'), N('StructTreeRoot'))
    const kids = PDFArray.withContext(this.target)
    const parents: Array<[number, PDFObject]> = []
    const ids = new Map<string, PDFObject>()
    let next = 0
    for (const [index, source] of this.sources.entries()) {
      const original = tagged[index]
      if (!original) continue
      const elements = new Map<PDFObject, PDFRef>()
      for (const kid of kidsOf(source.context, original.get(N('K')))) {
        const element = this.element(source, kid, rootRef, null, elements, 0)
        if (element) kids.push(element)
      }
      const offset = offsets[index] ?? 0
      for (const [key, value] of treeEntries(source.context, original.get(N('ParentTree')), 'Nums')) {
        if (!(key instanceof PDFNumber)) continue
        const list = arrayOf(source.context, value)
        const number = key.asNumber() + offset
        if (!list) {
          const element = elements.get(value)
          if (element) parents.push([number, element])
        } else if (list.asArray().some((item) => elements.has(item))) {
          const array = PDFArray.withContext(this.target)
          for (const item of list.asArray()) array.push(elements.get(item) ?? PDFNull)
          parents.push([number, this.target.register(array)])
        }
        next = Math.max(next, number + 1)
      }
      for (const [key, value] of treeEntries(source.context, original.get(N('IDTree')), 'Names')) {
        const element = elements.get(value)
        const id = textOf(source.context, key)
        if (element && id !== null && !ids.has(id)) ids.set(id, element)
      }
      for (const name of ['RoleMap', 'ClassMap']) {
        const map = dictOf(source.context, original.get(N(name)))
        if (!map) continue
        const merged = root.lookupMaybe(N(name), PDFDict) ?? PDFDict.withContext(this.target)
        for (const [key, value] of map.entries()) if (!merged.has(key)) merged.set(key, source.copy(value))
        root.set(N(name), merged)
      }
      const spaces = itemsOf(source.context, original.get(N('Namespaces')))
      if (spaces.length > 0) {
        const merged = root.lookupMaybe(N('Namespaces'), PDFArray) ?? PDFArray.withContext(this.target)
        for (const space of spaces) merged.push(source.copy(space))
        root.set(N('Namespaces'), merged)
      }
    }
    if (kids.size() === 0) return
    root.set(N('K'), kids)
    const nums = PDFArray.withContext(this.target)
    for (const [number, value] of parents.toSorted((a, b) => a[0] - b[0])) {
      nums.push(PDFNumber.of(number))
      nums.push(value)
    }
    const parentTree = PDFDict.withContext(this.target)
    parentTree.set(N('Nums'), nums)
    root.set(N('ParentTree'), this.target.register(parentTree))
    root.set(N('ParentTreeNextKey'), PDFNumber.of(next))
    if (ids.size > 0) root.set(N('IDTree'), this.target.register(nameTree(this.target, ids)))
    this.target.assign(rootRef, root)
    this.doc.catalog.set(N('StructTreeRoot'), rootRef)
    const [first] = this.sources
    const original = first && dictOf(first.context, first.catalog.get(N('MarkInfo')))
    const marks = first && original ? first.copyDict(original) : PDFDict.withContext(this.target)
    marks.set(N('Marked'), PDFBool.True)
    this.doc.catalog.set(N('MarkInfo'), marks)
  }

  /** Um elemento da marcação com o que ficou dele; `null` quando tudo o que ele marcava estava em outras páginas. */
  private element(source: Source, item: PDFObject, parent: PDFRef, inheritedPage: PDFObject | null, elements: Map<PDFObject, PDFRef>, depth: number): PDFRef | null {
    const original = dictOf(source.context, item)
    if (!original || depth > MAX_DEPTH || elements.has(item)) return null
    const ownPage = original.get(N('Pg')) ?? null
    const page = ownPage ?? inheritedPage
    const isKept = (value: PDFObject | null) => value instanceof PDFRef && source.kept.has(value)
    const ref = this.target.nextRef()
    if (item instanceof PDFRef) elements.set(item, ref)
    const kept: PDFObject[] = []
    for (const kid of kidsOf(source.context, original.get(N('K')))) {
      const value = source.context.lookup(kid)
      if (value instanceof PDFNumber) {
        if (isKept(page)) kept.push(value)
      } else if (value instanceof PDFDict && (value.lookup(N('Type')) === N('MCR') || value.lookup(N('Type')) === N('OBJR'))) {
        if (!isKept(value.get(N('Pg')) ?? page)) continue
        if (value.lookup(N('Type')) === N('OBJR')) {
          const target = value.get(N('Obj'))
          if (!target || source.copy(target) === PDFNull) continue
        }
        kept.push(source.copyDict(value))
      } else if (value instanceof PDFDict) {
        const element = this.element(source, kid, ref, page, elements, depth + 1)
        if (element) kept.push(element)
      }
    }
    if (kept.length === 0) {
      if (item instanceof PDFRef) elements.delete(item)
      return null
    }
    const copy = source.copyDict(original, ['P', 'K', 'Pg', 'Ref'])
    copy.set(N('P'), parent)
    if (isKept(ownPage)) copy.set(N('Pg'), source.copy(ownPage as PDFRef))
    const [only] = kept
    if (kept.length === 1 && only) copy.set(N('K'), only)
    else {
      const list = PDFArray.withContext(this.target)
      for (const kid of kept) list.push(kid)
      copy.set(N('K'), list)
    }
    this.target.assign(ref, copy)
    return ref
  }

  /* O documento */

  /**
   * Título, autor, idioma e como abrir: os do primeiro PDF. O perfil de cor e a ficha em XML (que pode dizer "isto é um
   * PDF/A") só quando ele é o único: com outros juntos, não seriam mais verdade.
   */
  properties(first: Source | undefined): void {
    if (!first) return
    const { catalog, context } = first
    const info = context.trailerInfo.Info
    if (info && dictOf(context, info)) {
      const copy = first.copy(info)
      this.target.trailerInfo.Info = copy instanceof PDFRef ? copy : this.target.register(copy)
    }
    for (const key of ['Lang', 'ViewerPreferences', 'PageLayout', 'PageMode', 'Extensions', ...(this.sources.length === 1 ? ['Metadata', 'OutputIntents'] : [])]) {
      const value = catalog.get(N(key))
      if (value) this.doc.catalog.set(N(key), first.copy(value))
    }
    if (this.doc.catalog.lookup(N('PageMode')) === N('UseOutlines') && !this.doc.catalog.has(N('Outlines'))) this.doc.catalog.delete(N('PageMode'))
    const open = context.lookup(catalog.get(N('OpenAction')))
    const destination = open instanceof PDFArray ? first.copyDestination(open) : open instanceof PDFDict && isInternal(open) ? first.copyDestination(open.get(N('D'))) : null
    if (destination) this.doc.catalog.set(N('OpenAction'), destination)
  }
}

/** Os filhos de um elemento da marcação: um só ou uma lista. */
function kidsOf(context: PDFContext, value: PDFObject | undefined): PDFObject[] {
  if (!value) return []
  const list = context.lookup(value)
  return list instanceof PDFArray ? list.asArray() : [value]
}

/** Uma lista de nomes em ordem, como o PDF pede. */
function nameTree(context: PDFContext, entries: ReadonlyMap<string, PDFObject>): PDFDict {
  const names = PDFArray.withContext(context)
  const encoded = [...entries].map(([name, value]) => [/^[\x20-\x7e]*$/.test(name) ? PDFString.of(name.replace(/[\\()]/g, String.raw`\$&`)) : PDFHexString.fromText(name), value] as const)
  const order = (a: Uint8Array, b: Uint8Array) => {
    for (let at = 0; at < Math.min(a.length, b.length); at += 1) if (a[at] !== b[at]) return (a[at] ?? 0) - (b[at] ?? 0)
    return a.length - b.length
  }
  for (const [name, value] of encoded.toSorted((a, b) => order(a[0].asBytes(), b[0].asBytes()))) {
    names.push(name)
    names.push(value)
  }
  const tree = PDFDict.withContext(context)
  tree.set(N('Names'), names)
  return tree
}

/** Fontes e codificações do segundo formulário que o primeiro não tem. */
function mergeResources(context: PDFContext, form: PDFDict, other: PDFDict): void {
  const [mine, theirs] = [dictOf(context, form.get(N('DR'))), dictOf(context, other.get(N('DR')))]
  if (!theirs) return
  if (!mine) {
    form.set(N('DR'), theirs)
    return
  }
  for (const [kind, value] of theirs.entries()) {
    const group = dictOf(context, value)
    const known = dictOf(context, mine.get(kind))
    if (!known) mine.set(kind, value)
    else if (group) for (const [key, item] of group.entries()) if (!known.has(key)) known.set(key, item)
  }
}

interface Label {
  style: string | null
  prefix: string
  number: number
}

/** O rótulo de cada página; `null` quando o PDF usa a contagem comum. */
function pageLabels({ context, catalog, pages }: Source): Label[] | null {
  const ranges = treeEntries(context, catalog.get(N('PageLabels')), 'Nums').flatMap(([key, value]) => {
    const dict = dictOf(context, value)
    return key instanceof PDFNumber && dict ? [{ from: key.asNumber(), dict }] : []
  })
  if (ranges.length === 0) return null
  return pages.map((_, index) => {
    const range = ranges.findLast(({ from }) => from <= index)
    if (!range) return { style: 'D', prefix: '', number: index + 1 }
    const style = range.dict.lookup(N('S'))
    return { style: style instanceof PDFName ? style.decodeText() : null, prefix: textOf(context, range.dict.get(N('P'))) ?? '', number: (numberOf(context, range.dict.get(N('St'))) ?? 1) + index - range.from }
  })
}

/** Assinado digitalmente: qualquer mudança, mesmo um giro, invalida a assinatura. */
export function isSigned(doc: PDFDocument): boolean {
  const { context, catalog } = doc
  const seen = new Set<PDFDict>()
  const visit = (value: PDFObject, type: PDFObject | undefined, depth: number): boolean => {
    const field = dictOf(context, value)
    if (!field || seen.has(field) || depth > MAX_DEPTH) return false
    seen.add(field)
    const own = field.lookup(N('FT')) ?? type
    if (own === N('Sig') && field.has(N('V')) && dictOf(context, field.get(N('V')))) return true
    return itemsOf(context, field.get(N('Kids'))).some((kid) => visit(kid, own, depth + 1))
  }
  return itemsOf(context, dictOf(context, catalog.get(N('AcroForm')))?.get(N('Fields'))).some((field) => visit(field, undefined, 0))
}

/** Tira o selo de uma assinatura que deixou de valer: o desenho dela continua na página. */
export function retireSignatures(doc: PDFDocument): void {
  const { context, catalog } = doc
  const seen = new Set<PDFDict>()
  const visit = (value: PDFObject, type: PDFObject | undefined, depth: number): void => {
    const field = dictOf(context, value)
    if (!field || seen.has(field) || depth > MAX_DEPTH) return
    seen.add(field)
    const own = field.lookup(N('FT')) ?? type
    if (own === N('Sig')) {
      field.delete(N('V'))
      field.delete(N('Lock'))
      // Sem isto, tocar no lugar dela pediria uma assinatura nova.
      field.set(N('Ff'), PDFNumber.of((numberOf(context, field.get(N('Ff'))) ?? 0) | 1))
    }
    for (const kid of itemsOf(context, field.get(N('Kids')))) visit(kid, own, depth + 1)
  }
  const form = dictOf(context, catalog.get(N('AcroForm')))
  for (const field of itemsOf(context, form?.get(N('Fields')))) visit(field, undefined, 0)
  form?.delete(N('SigFlags'))
  catalog.delete(N('Perms'))
  catalog.delete(N('DSS'))
}

export interface ComposeOptions {
  /** Os arquivos anexados ao documento vão junto (não em uma parte dele, como ao extrair). */
  attachments: boolean
}

/** Um PDF novo com as páginas pedidas, na ordem. As origens não mudam. */
export async function compose(documents: readonly PDFDocument[], refs: readonly PageRef[], { attachments }: ComposeOptions): Promise<{ doc: PDFDocument; lost: Loss[] }> {
  const doc = await PDFDocument.create({ updateMetadata: false })
  // O que a biblioteca acabou de colocar (campos preenchidos, fontes) só vira objeto aqui.
  for (const document of documents) await document.flush()
  const used = [...new Set(refs.filter((ref) => ref.page >= 0).map((ref) => ref.file))].toSorted((a, b) => a - b)
  const offsets: number[] = []
  let offset = 0
  const sources = used.flatMap((file) => {
    const document = documents[file]
    if (!document) return []
    const source = new Source(document, doc.context, new Set(refs.filter((ref) => ref.file === file).map((ref) => ref.page)), offset)
    offsets.push(offset)
    offset += 1 + treeEntries(document.context, dictOf(document.context, document.catalog.get(N('StructTreeRoot')))?.get(N('ParentTree')), 'Nums').reduce((highest, [key]) => Math.max(highest, key instanceof PDFNumber ? key.asNumber() + 1 : 0), 0)
    return [source]
  })
  const byFile = new Map(used.map((file, index) => [file, sources[index]]))
  const composer = new Composer(doc, sources)

  // As páginas primeiro, todas: o resto aponta para elas.
  const copies = new Map<string, PDFPage>()
  for (const ref of refs) {
    const key = `${ref.file}:${ref.page}`
    const source = byFile.get(ref.file)
    if (ref.page < 0 || !source || copies.has(key)) continue
    const page = composer.page(source, ref.page)
    if (page) copies.set(key, page)
  }
  for (const source of sources) source.drain()
  composer.forms()

  const angles = new Map([...copies].map(([key, page]) => [key, page.getRotation().angle]))
  const placed = new Set<PDFPage>()
  for (const ref of refs) {
    const key = `${ref.file}:${ref.page}`
    const copy = copies.get(key)
    let page: PDFPage
    if (!copy) {
      const previous = doc.getPageCount() > 0 ? doc.getPage(doc.getPageCount() - 1).getSize() : undefined
      page = doc.addPage(ref.size ?? (previous ? [previous.width, previous.height] : A4))
    } else {
      page = placed.has(copy) ? composer.repeat(copy, angles.get(key) ?? 0) : copy
      placed.add(copy)
      doc.addPage(page)
    }
    if (ref.rotation) page.setRotation(degrees((((page.getRotation().angle + ref.rotation) % 360) + 360) % 360))
  }

  composer.outlines()
  composer.names(attachments)
  composer.labels(refs.map((ref) => ({ ...ref, file: used.indexOf(ref.file) })))
  composer.layers()
  composer.structure(offsets)
  composer.properties(sources[0])
  for (const source of sources) source.drain()
  return { doc, lost: [...composer.lost] }
}
