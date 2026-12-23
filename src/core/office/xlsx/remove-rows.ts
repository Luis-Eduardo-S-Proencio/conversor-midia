/**
 * Tira linhas inteiras de uma aba mudando só o que precisa mudar no próprio arquivo, como o Excel faz: as de baixo
 * sobem, e tudo o que cita linhas (fórmulas de todas as abas, mesclas, regras, filtros, tabelas, comentários, figuras,
 * gráficos, nomes) passa a citar o lugar novo. O resto do arquivo continua igual, byte a byte.
 */
import { UserError } from '../../user-error'
import { valueKey } from './duplicates'
import { mapReferences, moveFormula, referenceText, tokens, type Point, type Reference } from './formula'
import { attribute, contentOf, element, elements, parseMarkup, remove, setAttribute, setContent, walk, writeMarkup, type Markup, type MarkupDocument } from './markup'
import { dropParts, encodePart, writePart } from './parts'
import { MAX_ROW, areaText, areasText, cellAddress, inside, parseArea, parseAreas, parseCell, type Area } from './refs'
import { RemovedRows } from './removed-rows'
import { decodeXml, encodeXml } from './text'
import { openShared, rawAttribute, withAttribute, type Parts, type SheetCell, type SheetRef, type SheetRow, type Workbook, type Worksheet } from './workbook'

export interface RemovalReport {
  /** Fórmulas que dependiam de uma linha removida e ficaram com o valor que tinham ("Resumo!B4"). */
  frozen: string[]
  /** Fórmulas que somam ou citam as linhas removidas: o Excel as recalcula ao abrir. */
  recalculated: number
  /** Comentários que estavam nas linhas removidas. */
  comments: number
  /** Nomes, regras e gráficos que só citavam linhas removidas. */
  broken: string[]
  /** Fórmulas com INDIRETO: o endereço está em um texto, que ninguém consegue acompanhar. */
  indirect: number
  pivots: number
  signature: boolean
  protectedSheet: boolean
}

interface Change {
  /** A fórmula nova; `null` quando fica só o valor. */
  formula: string | null
  /** O resultado gravado já não vale. */
  stale: boolean
  /** O texto da fórmula ficou diferente. */
  moved: boolean
}

interface FormulaCell {
  sheet: SheetRef
  key: string
  address: string
  change: Change
  /** De quem ela depende, para saber quem mais muda junto. */
  uses: Array<{ path: string; area: Area }>
}

const keyOf = (row: number, column: number) => `${row}:${column}`

/** Funções cujo resultado depende do lugar das linhas, e não só do que está nelas. */
const BY_PLACE = new Set(['ROW', 'OFFSET', 'INDIRECT', 'CELL', 'FORMULATEXT'])
/** Só a própria linha da tabela: não muda com as outras. */
const THIS_ROW = /^[^[]*\[(?:@|\[#(?:This Row|Esta Linha)\])/i
/** Uma área maior que isto é procurada como área; as menores, célula por célula. */
const SMALL_AREA = 64
/** Acima disto, procurar quem depende de quem custa mais do que recalcular tudo. */
const MAX_LOOKUPS = 30_000_000

const fullArea = (start: Point, end: Point | null): Area => {
  const other = end ?? start
  const rows = [start.row ?? 1, other.row ?? MAX_ROW]
  const columns = [start.column ?? 1, other.column ?? 16_384]
  return { top: Math.min(...rows), bottom: Math.max(...rows), left: Math.min(...columns), right: Math.max(...columns) }
}

const isTrue = (value: string | undefined) => value === '1' || value === 'true'

class RowRemover {
  private readonly workbook: Workbook
  private readonly home: SheetRef
  private readonly removed: RemovedRows
  /** Para cada linha que sai, a igual a ela que ficou. */
  private readonly twins: ReadonlyMap<number, number>
  private readonly sheet: Worksheet
  private readonly byNumber: Map<number, SheetRow>
  private readonly cellCache = new Map<number, Map<number, SheetCell>>()
  private readonly changes = new Map<string, Map<string, Change>>()
  private readonly parts: Parts
  /** Células que receberam o valor de uma mescla que perdeu a primeira linha ("linha:coluna", contadas como eram). */
  readonly inheritors = new Set<string>()
  readonly report: RemovalReport = { frozen: [], recalculated: 0, comments: 0, broken: [], indirect: 0, pivots: 0, signature: false, protectedSheet: false }

  constructor(workbook: Workbook, home: SheetRef, twins: ReadonlyMap<number, number>) {
    this.workbook = workbook
    this.home = home
    this.twins = twins
    this.removed = new RemovedRows(twins.keys())
    this.sheet = workbook.sheet(home)
    this.byNumber = new Map(this.sheet.rows.map((row) => [row.number, row]))
    this.parts = { ...workbook.parts }
  }

  run(): Parts {
    this.checkPivots()
    this.report.protectedSheet = isTrue(attribute(element(this.sheet.document.root, 'sheetProtection'), 'sheet'))
    this.planFormulas()
    for (const ref of this.workbook.sheets) {
      if (ref === this.home) this.writeHome()
      else this.writeOther(ref)
    }
    this.related()
    this.eachDrawing()
    this.book()
    return this.parts
  }

  /* Endereços */

  private isHome(name: string | null, from: SheetRef): boolean {
    return name === null ? from === this.home : name.toLowerCase() === this.home.name.toLowerCase()
  }

  private pathOf(name: string | null, from: SheetRef): string {
    return name === null ? from.path : (this.workbook.sheets.find((ref) => ref.name.toLowerCase() === name.toLowerCase())?.path ?? '')
  }

  /** "Jan:Mar!B2" passa pela aba. */
  private crosses(reference: Reference): boolean {
    if (reference.lastSheet === null || reference.external) return false
    const at = (name: string | null) => this.workbook.sheets.findIndex((ref) => ref.name.toLowerCase() === name?.toLowerCase())
    const own = this.workbook.sheets.indexOf(this.home)
    return own >= at(reference.sheet) && own <= at(reference.lastSheet)
  }

  private cellAt(row: number, column: number): SheetCell | undefined {
    let cells = this.cellCache.get(row)
    if (!cells) {
      const found = this.byNumber.get(row)
      cells = new Map(found ? this.sheet.cells(found).map((cell) => [cell.column, cell]) : [])
      this.cellCache.set(row, cells)
    }
    return cells.get(column)
  }

  private keyAt(row: number, column: number): string {
    const cell = this.cellAt(row, column)
    return cell ? valueKey(this.workbook.content(cell)) : ''
  }

  /** Para onde vai a linha citada; `null` quando ela saiu e nada tem o mesmo valor. */
  private cellRow(row: number, column: number | null): number | null {
    if (!this.removed.has(row)) return this.removed.after(row)
    const twin = this.twins.get(row)
    if (twin === undefined || column === null) return null
    return this.keyAt(row, column) === this.keyAt(twin, column) ? this.removed.after(twin) : null
  }

  /** O endereço novo de uma citação desta aba; `null` quando ela não tem mais para onde ir. */
  private moved({ prefix, start, end }: Reference): string | null {
    if (start.row === null) return referenceText({ prefix, start, end })
    if (!end) {
      const row = this.cellRow(start.row, start.column)
      return row === null ? null : referenceText({ prefix, start: { ...start, row }, end })
    }
    const [first, last] = [Math.min(start.row, end.row ?? start.row), Math.max(start.row, end.row ?? start.row)]
    const rows = this.removed.span(first, last)
    if (!rows) return null
    const [top, bottom] = start.row <= (end.row ?? start.row) ? rows : [rows[1], rows[0]]
    return referenceText({ prefix, start: { ...start, row: top }, end: { ...end, row: bottom } })
  }

  /** Fórmulas fora das células (nomes, gráficos, controles): o que ficou sem lugar vira "#REF!", como no Excel. */
  private moveText(text: string, from: SheetRef): { text: string; broken: boolean } {
    let broken = false
    const changed = mapReferences(text, (reference) => {
      if (reference.external || reference.lastSheet !== null || !this.isHome(reference.sheet, from)) return null
      const next = this.moved(reference)
      if (next !== null) return next
      broken = true
      return `${reference.prefix && `${reference.prefix}!`}#REF!`
    })
    return { text: changed, broken }
  }

  /**
   * Fórmula de regra (formatação condicional, validação): os endereços sem "$" valem a partir da primeira célula da
   * regra e andam com ela; os com "$" são lugares fixos.
   */
  private moveRule(text: string, from: SheetRef, step: number): string {
    const point = (own: Point, home: boolean): number | null => {
      if (own.row === null) return null
      if (!own.rowFixed) return Math.max(1, own.row + step)
      return home ? this.removed.after(own.row) : own.row
    }
    return mapReferences(text, (reference) => {
      const home = !reference.external && reference.lastSheet === null && this.isHome(reference.sheet, from)
      const { start, end, prefix } = reference
      if (home && (start.rowFixed || start.row === null) && (!end || end.rowFixed || end.row === null)) return this.moved(reference) ?? `${prefix && `${prefix}!`}#REF!`
      return referenceText({ prefix, start: { ...start, row: point(start, home) }, end: end && { ...end, row: point(end, home) } })
    })
  }

  /* Fórmulas das células */

  private planFormulas(): void {
    const all: FormulaCell[] = []
    for (const ref of this.workbook.sheets) {
      const sheet = this.workbook.sheet(ref)
      const shared = openShared(sheet, moveFormula)
      for (const row of sheet.rows) {
        if (!row.inner.includes(`<${sheet.prefix}f`) || (ref === this.home && this.removed.has(row.number))) continue
        for (const cell of sheet.cells(row)) if (cell.formula) all.push(this.plan(ref, row.number, cell, shared.get(keyOf(row.number, cell.column))))
      }
    }
    this.spread(all)
    for (const { sheet, key, address, change } of all) {
      const list = this.changes.get(sheet.path) ?? new Map<string, Change>()
      list.set(key, change)
      this.changes.set(sheet.path, list)
      if (change.formula === null) this.report.frozen.push(address)
      else if (change.stale) this.report.recalculated += 1
    }
  }

  private plan(sheet: SheetRef, row: number, cell: SheetCell, opened: string | undefined): FormulaCell {
    const formula = cell.formula ?? { attrs: '', text: '' }
    const source = opened ?? formula.text
    const kind = rawAttribute(formula.attrs, 't')
    const uses: FormulaCell['uses'] = []
    let stale = false
    let lost = false
    let text = ''
    for (const token of tokens(source)) {
      let next = token.text
      if (token.type === 'function') {
        const name = token.text.toUpperCase()
        if (BY_PLACE.has(name)) stale = true
        if (name === 'INDIRECT') this.report.indirect += 1
      } else if (token.type === 'name') {
        // Variáveis de LET e LAMBDA são da própria fórmula.
        if (!/^_xlpm\./i.test(token.text)) stale = true
      } else if (token.type === 'table') {
        if (!THIS_ROW.test(token.text)) stale = true
      } else if (token.type === 'reference') {
        const { reference } = token
        if (reference.lastSheet !== null) stale ||= this.crosses(reference)
        else if (!reference.external) {
          const area = fullArea(reference.start, reference.end)
          uses.push({ path: this.pathOf(reference.sheet, sheet), area })
          if (this.isHome(reference.sheet, sheet)) {
            const moved = this.moved(reference)
            if (moved === null) lost = true
            next = moved ?? `${reference.prefix && `${reference.prefix}!`}#REF!`
            if (reference.end && this.removed.touches(area.top, area.bottom)) stale = true
          }
        }
      }
      text += next
    }
    // Fórmula de várias células com uma linha no meio saindo: nem o Excel deixa mudar só um pedaço.
    const range = kind === 'array' || kind === 'dataTable' ? parseArea(rawAttribute(formula.attrs, 'ref') ?? '') : null
    // Fórmula compartilhada sem a primeira: o arquivo já veio sem o texto dela.
    if (kind === 'shared' && opened === undefined) lost = true
    if (range && sheet === this.home && this.removed.touches(range.top, range.bottom)) lost = true
    if (kind === 'dataTable' && sheet === this.home) for (const name of ['r1', 'r2']) lost ||= this.removed.has(parseCell(rawAttribute(formula.attrs, name) ?? '')?.row ?? 0)
    // Sem o valor gravado não há o que deixar no lugar: fica a fórmula, com o "#REF!" do Excel.
    const frozen = lost && this.workbook.content(cell).kind !== 'pending'
    return {
      sheet,
      key: keyOf(row, cell.column),
      address: `${sheet.name}!${cellAddress(sheet === this.home ? this.removed.after(row) : row, cell.column)}`,
      change: { formula: frozen ? null : text, stale: !frozen && (stale || lost), moved: text !== source },
      uses: frozen ? [] : uses,
    }
  }

  /** Quem depende de uma fórmula que vai mudar também muda. */
  private spread(all: readonly FormulaCell[]): void {
    const byCell = new Map<string, number[]>()
    const byArea = new Map<string, Map<string, { area: Area; users: number[] }>>()
    all.forEach(({ uses }, index) => {
      for (const { path, area } of uses) {
        if ((area.bottom - area.top + 1) * (area.right - area.left + 1) <= SMALL_AREA) {
          for (let row = area.top; row <= area.bottom; row += 1) {
            for (let column = area.left; column <= area.right; column += 1) {
              const key = `${path}:${keyOf(row, column)}`
              const users = byCell.get(key)
              if (users) users.push(index)
              else byCell.set(key, [index])
            }
          }
          continue
        }
        const areas = byArea.get(path) ?? new Map<string, { area: Area; users: number[] }>()
        byArea.set(path, areas)
        const known = areas.get(areaText(area))
        if (known) known.users.push(index)
        else areas.set(areaText(area), { area, users: [index] })
      }
    })
    const queue = all.flatMap(({ change }, index) => (change.stale ? [index] : []))
    let lookups = 0
    const mark = (index: number) => {
      const item = all[index]
      if (!item || item.change.stale || item.change.formula === null) return
      item.change.stale = true
      queue.push(index)
    }
    for (let at = 0; at < queue.length; at += 1) {
      const item = all[queue[at] ?? 0]
      if (!item) continue
      for (const index of byCell.get(`${item.sheet.path}:${item.key}`) ?? []) mark(index)
      const [row = 0, column = 0] = item.key.split(':').map(Number)
      const areas = byArea.get(item.sheet.path)
      if (!areas) continue
      lookups += areas.size
      if (lookups > MAX_LOOKUPS) {
        for (const { change } of all) if (change.formula !== null) change.stale = true
        return
      }
      for (const { area, users } of areas.values()) if (row >= area.top && row <= area.bottom && column >= area.left && column <= area.right) for (const index of users) mark(index)
    }
  }

  /* Escrever as abas */

  private cellText(sheet: Worksheet, cell: SheetCell, row: number, change: Change | undefined): string {
    const tag = `${sheet.prefix}c`
    let attrs = withAttribute(cell.attrs, 'r', cellAddress(row, cell.column))
    let { inner } = cell
    if (change && cell.formula) {
      const formulaTag = `${sheet.prefix}f`
      const formulaPattern = new RegExp(String.raw`<${formulaTag}(?=[\s/>])[^>]*?(?:/>|>[\s\S]*?</${formulaTag}>)`)
      if (change.formula === null) {
        inner = inner.replace(formulaPattern, '')
        attrs = withAttribute(attrs, 'cm', null)
      } else {
        inner = inner.replace(formulaPattern, () => this.formulaElement(formulaTag, cell.formula?.attrs ?? '', change.formula ?? '', sheet))
        if (change.stale) {
          const valueTag = `${sheet.prefix}v`
          inner = inner.replace(new RegExp(String.raw`<${valueTag}(?=[\s/>])[^>]*?(?:/>|>[\s\S]*?</${valueTag}>)`), '')
          attrs = withAttribute(attrs, 't', null)
        }
      }
    }
    return inner === '' ? `<${tag}${attrs}/>` : `<${tag}${attrs}>${inner}</${tag}>`
  }

  private formulaElement(tag: string, attrs: string, text: string, sheet: Worksheet): string {
    let next = attrs
    if (rawAttribute(attrs, 't') === 'shared') for (const name of ['t', 'si', 'ref']) next = withAttribute(next, name, null)
    else if (sheet === this.sheet) {
      const area = parseArea(rawAttribute(attrs, 'ref') ?? '')
      const moved = area && this.removed.area(area)
      if (moved) next = withAttribute(next, 'ref', areaText(moved))
      for (const name of ['r1', 'r2']) {
        const point = parseCell(rawAttribute(attrs, name) ?? '')
        if (point) next = withAttribute(next, name, cellAddress(this.removed.after(point.row), point.column))
      }
    }
    return `<${tag}${next}>${encodeXml(text)}</${tag}>`
  }

  /** Mescla que perde a primeira linha: o valor dela, que vale para todas, desce para a primeira que ficou. */
  private inherited(): Map<number, Map<number, { cell: SheetCell; row: number }>> {
    const list = new Map<number, Map<number, { cell: SheetCell; row: number }>>()
    for (const node of elements(element(this.sheet.document.root, 'mergeCells'), 'mergeCell')) {
      const area = parseArea(attribute(node, 'ref') ?? '')
      if (!area || !this.removed.has(area.top)) continue
      let row = area.top
      while (row <= area.bottom && this.removed.has(row)) row += 1
      const cell = this.cellAt(area.top, area.left)
      if (row > area.bottom || !cell) continue
      const cells = list.get(row) ?? new Map<number, { cell: SheetCell; row: number }>()
      cells.set(area.left, { cell, row: area.top })
      list.set(row, cells)
      this.inheritors.add(keyOf(row, area.left))
    }
    return list
  }

  private writeHome(): void {
    const { sheet, home } = this
    const changes = this.changes.get(home.path)
    const inherited = this.inherited()
    const rows: string[] = []
    const tag = `${sheet.prefix}row`
    for (const row of sheet.rows) {
      if (this.removed.has(row.number)) continue
      const number = this.removed.after(row.number)
      const extra = inherited.get(row.number)
      const attrs = withAttribute(row.attrs, 'r', number)
      if (row.inner === '' && !extra) {
        rows.push(`<${tag}${attrs}/>`)
        continue
      }
      const cells = sheet.cells(row).filter((cell) => !extra?.has(cell.column))
      const written = cells.map((cell) => ({ column: cell.column, text: this.cellText(sheet, cell, number, changes?.get(keyOf(row.number, cell.column))) }))
      for (const { cell } of extra?.values() ?? []) {
        // A fórmula da linha que saiu não foi replanejada: na mescla, fica o valor dela.
        const change = cell.formula ? { formula: null, stale: false, moved: true } : undefined
        written.push({ column: cell.column, text: this.cellText(sheet, cell, number, change) })
      }
      rows.push(`<${tag}${attrs}>${written.toSorted((a, b) => a.column - b.column).map(({ text }) => text).join('')}</${tag}>`)
    }
    this.mapTree(sheet.document.root, home)
    this.finishSheet(home.path, sheet, rows)
  }

  private writeOther(ref: SheetRef): void {
    const sheet = this.workbook.sheet(ref)
    const changes = this.changes.get(ref.path)
    const touched = this.mapTree(sheet.document.root, ref)
    const changed = changes && [...changes.values()].some((change) => change.moved || change.stale || change.formula === null)
    if (!changed && !touched) return
    const tag = `${sheet.prefix}row`
    const rows = sheet.rows.map((row) => {
      if (row.inner === '') return `<${tag}${row.attrs}/>`
      if (!changed || !row.inner.includes(`<${sheet.prefix}f`)) return `<${tag}${row.attrs}>${row.inner}</${tag}>`
      const cells = sheet.cells(row).map((cell) => this.cellText(sheet, cell, row.number, changes.get(keyOf(row.number, cell.column))))
      return `<${tag}${row.attrs}>${cells.join('')}</${tag}>`
    })
    this.finishSheet(ref.path, sheet, rows)
  }

  private finishSheet(path: string, sheet: Worksheet, rows: readonly string[]): void {
    sheet.data.children = [rows.join('')]
    this.parts[path] = encodePart(writeMarkup(sheet.document))
    sheet.data.children = []
  }

  /* O resto da aba */

  /** Muda o que cita linhas fora das células. Devolve se mudou alguma coisa. */
  private mapTree(root: Markup, from: SheetRef): boolean {
    const own = from === this.home
    let changed = false
    const drop: Array<[Markup, Markup]> = []
    const text = (node: Markup, step: number) => {
      const before = contentOf(node)
      const after = this.moveRule(before, from, step)
      if (after === before) return
      setContent(node, after)
      changed = true
    }
    const formulas = (node: Markup, step: number) => {
      // No formato novo, a fórmula fica dentro de um `<xm:f>`; no antigo, no próprio elemento.
      const inner = elements(node, 'f')
      if (inner.length > 0) for (const item of inner) text(item, step)
      else if (/^(?:formula\d?|f)$/.test(node.local)) text(node, step)
    }
    /** As áreas novas e quanto a primeira célula subiu; `null` quando não sobrou nenhuma. */
    const areas = (written: string): { text: string; step: number } | null => {
      const before = parseAreas(written)
      const after = before.flatMap((area) => this.removed.area(area) ?? [])
      if (after.length === 0) return null
      const top = (list: readonly Area[]) => Math.min(...list.map((area) => area.top))
      return { text: areasText(after), step: top(after) - top(before) }
    }
    /** Regra com lugar (atributo `sqref` ou elemento `<xm:sqref>`) e fórmulas. */
    const rule = (node: Markup, parent: Markup) => {
      const place = attribute(node, 'sqref')
      const holder = place === undefined ? element(node, 'sqref') : undefined
      const written = place ?? contentOf(holder)
      const next = own ? areas(written) : { text: written, step: 0 }
      if (!next) {
        drop.push([parent, node])
        return
      }
      if (holder) setContent(holder, next.text)
      else setAttribute(node, 'sqref', next.text)
      for (const item of elements(node)) {
        if (item.local === 'cfRule') {
          for (const inner of elements(item)) formulas(inner, next.step)
          walk(item, (deep) => {
            if (deep.local !== 'cfvo') return
            const value = attribute(deep, 'val')
            if (value !== undefined && attribute(deep, 'type') === 'formula') setAttribute(deep, 'val', this.moveRule(value, from, next.step))
            for (const f of elements(deep, 'f')) text(f, next.step)
          })
        } else formulas(item, next.step)
      }
    }
    walk(root, (node, parent) => {
      switch (node.local) {
        case 'conditionalFormatting':
        case 'dataValidation':
          rule(node, parent)
          break
        case 'sparkline': {
          const source = element(node, 'f')
          const place = element(node, 'sqref')
          const next = own ? areas(contentOf(place)) : { text: contentOf(place) }
          const moved = this.moveText(contentOf(source), from)
          if (!next || moved.broken) {
            drop.push([parent, node])
            if (next) this.report.broken.push('um minigráfico')
            break
          }
          if (place) setContent(place, next.text)
          if (source && moved.text !== contentOf(source)) {
            setContent(source, moved.text)
            changed = true
          }
          break
        }
        case 'hyperlink': {
          const location = attribute(node, 'location')
          if (location !== undefined && attribute(node, 'r:id') === undefined) {
            const moved = this.jump(location, from)
            if (moved !== location) {
              setAttribute(node, 'location', moved)
              changed = true
            }
          }
          if (own) this.moveRef(node, 'ref', parent, drop)
          break
        }
        case 'control':
        case 'controlPr':
          for (const name of ['linkedCell', 'listFillRange']) {
            const value = attribute(node, name)
            if (value === undefined) continue
            const moved = this.moveText(value, from).text
            if (moved !== value) changed = true
            setAttribute(node, name, moved)
          }
          break
        case 'dataRef': {
          const sheet = attribute(node, 'sheet')
          if (attribute(node, 'r:id') === undefined && this.isHome(sheet ?? null, from) && attribute(node, 'ref') !== undefined) {
            this.moveRef(node, 'ref', parent, drop)
            changed = true
          }
          break
        }
        default:
          if (own) this.moveOwn(node, parent, drop)
      }
    })
    for (const [parent, node] of drop) remove(parent, node)
    if (drop.length > 0) changed = true
    if (own) this.tidy(root)
    return changed || own
  }

  private moveRef(node: Markup, name: string, parent: Markup, drop: Array<[Markup, Markup]>): void {
    const area = parseArea(attribute(node, name) ?? '')
    if (!area) return
    const next = this.removed.area(area)
    if (next) setAttribute(node, name, areaText(next))
    else drop.push([parent, node])
  }

  /** Elementos da própria aba que citam linhas dela. */
  private moveOwn(node: Markup, parent: Markup, drop: Array<[Markup, Markup]>): void {
    const near = (name: string) => {
      const point = parseCell(attribute(node, name) ?? '')
      if (point) setAttribute(node, name, cellAddress(this.removed.after(point.row), point.column))
    }
    switch (node.local) {
      case 'dimension':
      case 'autoFilter':
      case 'sortState':
      case 'sortCondition':
        this.moveRef(node, 'ref', parent, drop)
        break
      case 'mergeCell': {
        this.moveRef(node, 'ref', parent, drop)
        // Uma célula só não é mescla: o Excel recusaria o arquivo.
        if (!(attribute(node, 'ref') ?? '').includes(':')) drop.push([parent, node])
        break
      }
      case 'cellWatch':
      case 'inputCells': {
        const row = parseCell(attribute(node, 'r') ?? '')?.row
        if (row !== undefined && this.removed.has(row)) drop.push([parent, node])
        else near('r')
        break
      }
      case 'protectedRange':
      case 'ignoredError': {
        const next = parseAreas(attribute(node, 'sqref') ?? '').flatMap((area) => this.removed.area(area) ?? [])
        if (next.length === 0) drop.push([parent, node])
        else setAttribute(node, 'sqref', areasText(next))
        break
      }
      case 'pane': {
        const split = Number(attribute(node, 'ySplit') ?? 0)
        if (/^frozen/.test(attribute(node, 'state') ?? '') && split > 0) {
          const top = parseCell(attribute(parent, 'topLeftCell') ?? '')?.row ?? 1
          const kept = this.removed.after(top + split) - this.removed.after(top)
          setAttribute(node, 'ySplit', kept === 0 ? null : String(kept))
        }
        near('topLeftCell')
        break
      }
      case 'selection': {
        const next = parseAreas(attribute(node, 'sqref') ?? '').flatMap((area) => this.removed.area(area) ?? [])
        near('activeCell')
        const active = parseCell(attribute(node, 'activeCell') ?? 'A1') ?? { row: 1, column: 1 }
        // A célula ativa tem de estar na seleção: senão, só ela fica selecionada.
        const at = next.findIndex((area) => inside(area, active.row, active.column))
        setAttribute(node, 'sqref', at >= 0 ? areasText(next) : cellAddress(active.row, active.column))
        setAttribute(node, 'activeCellId', at > 0 ? String(at) : null)
        break
      }
      case 'brk':
        if (parent.local === 'rowBreaks') {
          const row = this.removed.after(Number(attribute(node, 'id') ?? 0) + 1) - 1
          const repeated = elements(parent, 'brk').some((other) => other !== node && attribute(other, 'id') === String(row) && elements(parent, 'brk').indexOf(other) < elements(parent, 'brk').indexOf(node))
          if (row < 1 || repeated) drop.push([parent, node])
          else setAttribute(node, 'id', String(row))
        }
        break
      case 'from':
      case 'to':
        // Âncora de controle ou objeto: anda com as linhas, como as figuras.
        break
      case 'anchor':
        this.moveAnchor(node)
        break
      default:
        near('topLeftCell')
    }
  }

  /** As quantidades escritas em cada lista, e as listas que ficaram vazias. */
  private tidy(root: Markup): void {
    const visit = (node: Markup) => {
      for (const item of elements(node)) {
        visit(item)
        const inside = elements(item)
        if (/^(?:mergeCells|dataValidations|hyperlinks|protectedRanges|ignoredErrors|cellWatches|rowBreaks|sparklines|sparklineGroups|conditionalFormattings|scenario|scenarios)$/.test(item.local) && inside.length === 0) remove(node, item)
        else if (item.local === 'sparklineGroup' && !element(item, 'sparklines')) remove(node, item)
        else if (item.local === 'rowBreaks') {
          setAttribute(item, 'count', String(inside.length))
          if (attribute(item, 'manualBreakCount') !== undefined) setAttribute(item, 'manualBreakCount', String(inside.filter((child) => isTrue(attribute(child, 'man'))).length))
        } else if (/^(?:mergeCells|dataValidations|scenario)$/.test(item.local) && attribute(item, 'count') !== undefined) setAttribute(item, 'count', String(inside.length))
        else if ((item.local === 'ext' || item.local === 'extLst') && inside.length === 0 && contentOf(item).trim() === '') remove(node, item)
      }
    }
    visit(root)
  }

  /** Um link para dentro da planilha continua levando à mesma linha ou, se ela saiu, à que ficou. */
  private jump(location: string, from: SheetRef): string {
    return mapReferences(location, (reference) => {
      if (reference.external || reference.lastSheet !== null || !this.isHome(reference.sheet, from) || reference.start.row === null) return null
      const row = (own: number) => this.removed.after(this.removed.has(own) ? (this.twins.get(own) ?? own) : own)
      const end = reference.end && { ...reference.end, row: reference.end.row === null ? null : Math.max(row(reference.start.row), this.removed.after(reference.end.row)) }
      return referenceText({ prefix: reference.prefix, start: { ...reference.start, row: row(reference.start.row) }, end })
    })
  }

  /* Partes ligadas à aba */

  private edit(path: string, change: (document: MarkupDocument) => void): void {
    const bytes = this.parts[path]
    if (!bytes) return
    const document = parseMarkup(this.workbook.text(path) ?? '')
    change(document)
    this.parts[path] = writePart(document)
  }

  private checkPivots(): void {
    for (const relation of this.workbook.relations(this.home.path)) {
      if (relation.type !== 'pivotTable') continue
      const area = parseArea(attribute(element(parseMarkup(this.workbook.text(relation.target) ?? '').root, 'location'), 'ref') ?? '')
      if (area && this.removed.touches(area.top, area.bottom)) throw new UserError('Esta aba tem uma tabela dinâmica nas mesmas linhas dos dados repetidos, e o Excel não permite remover linhas dela. Mova a tabela dinâmica para outra aba e tente novamente.')
    }
  }

  private related(): void {
    for (const { type, target } of this.workbook.relations(this.home.path)) {
      switch (type) {
        case 'comments':
          this.report.comments += this.moveComments(target, 'comment')
          break
        case 'threadedComment':
          this.moveComments(target, 'threadedComment')
          break
        case 'vmlDrawing':
          this.moveVml(target)
          break
        case 'table':
          this.edit(target, ({ root }) => {
            this.moveRef(root, 'ref', root, [])
            walk(root, (node, parent) => {
              if (/^(?:autoFilter|sortState|sortCondition)$/.test(node.local)) this.moveRef(node, 'ref', parent, [])
              if (node.local === 'calculatedColumnFormula' || node.local === 'totalsRowFormula') setContent(node, this.moveText(contentOf(node), this.home).text)
            })
          })
          break
        case 'pivotTable':
          this.edit(target, ({ root }) => {
            const location = element(root, 'location')
            if (location) this.moveRef(location, 'ref', root, [])
          })
          break
        case 'ctrlProp':
          this.edit(target, ({ root }) => {
            for (const name of ['fmlaLink', 'fmlaRange', 'fmlaGroup', 'fmlaTxbx']) {
              const value = attribute(root, name)
              if (value !== undefined) setAttribute(root, name, this.moveText(value, this.home).text)
            }
          })
          break
        default:
      }
    }
  }

  private moveComments(path: string, name: string): number {
    let gone = 0
    this.edit(path, ({ root }) => {
      const visit = (node: Markup) => {
        for (const item of elements(node)) {
          if (item.local !== name) {
            visit(item)
            continue
          }
          const point = parseCell(attribute(item, 'ref') ?? '')
          if (!point) continue
          if (this.removed.has(point.row)) {
            remove(node, item)
            gone += 1
          } else setAttribute(item, 'ref', cellAddress(this.removed.after(point.row), point.column))
        }
      }
      visit(root)
    })
    return gone
  }

  /** As caixas dos comentários e dos controles antigos: um XML que nem sempre fecha direito, mudado só nos números. */
  private moveVml(path: string): void {
    const source = this.workbook.text(path)
    if (source === null) return
    const next = source.replace(/<v:shape\s[\s\S]*?<\/v:shape>/g, (shape) => {
      const row = /<x:Row>\s*(\d+)\s*<\/x:Row>/.exec(shape)
      if (row && /ObjectType=["']Note["']/.test(shape) && this.removed.has(Number(row[1]) + 1)) return ''
      return shape
        .replace(/(<x:Row>)\s*(\d+)\s*(<\/x:Row>)/, (_, open: string, value: string, close: string) => `${open}${this.removed.after(Number(value) + 1) - 1}${close}`)
        .replace(/(<x:Anchor>)([^<]*)(<\/x:Anchor>)/, (whole, open: string, value: string, close: string) => {
          const numbers = value.split(',').map((item) => Number(item.trim()))
          if (numbers.length !== 8 || numbers.some((item) => !Number.isFinite(item))) return whole
          const [top = 0, bottom = 0] = [numbers[2], numbers[6]]
          numbers[2] = this.removed.after(top + 1) - 1
          numbers[6] = numbers[2] + bottom - top
          return `${open}${numbers.join(', ')}${close}`
        })
        .replace(/(<x:(FmlaLink|FmlaRange|FmlaTxbx|FmlaPict)>)([^<]*)(<\/x:\2>)/g, (_, open: string, _name: string, value: string, close: string) => `${open}${encodeXml(this.moveText(decodeXml(value), this.home).text)}${close}`)
    })
    this.parts[path] = encodePart(next)
  }

  /** Figura, forma ou gráfico: a ponta de cima anda com a linha dela; a de baixo mantém a altura. */
  private moveAnchor(anchor: Markup): void {
    const [from, to] = [element(anchor, 'from'), element(anchor, 'to')]
    const top = element(from, 'row')
    if (!top) return
    const before = Number(contentOf(top))
    if (!Number.isFinite(before)) return
    const after = this.removed.after(before + 1) - 1
    const offset = element(from, 'rowOff')
    setContent(top, String(after))
    if (offset && this.removed.has(before + 1)) setContent(offset, '0')
    const bottom = element(to, 'row')
    if (bottom) setContent(bottom, String(Number(contentOf(bottom)) + after - before))
  }

  /** Desenhos e gráficos de todas as abas: os da aba andam, e os que citam as linhas dela passam a citar o lugar novo. */
  private eachDrawing(): void {
    const own = new Set(this.workbook.relations(this.home.path).flatMap((relation) => (relation.type === 'drawing' ? [relation.target] : [])))
    const name = encodeXml(this.home.name)
    for (const path of Object.keys(this.parts)) {
      if (!/\.xml$/.test(path) || /\/(?:worksheets|theme)\//.test(path)) continue
      if (own.has(path)) {
        this.edit(path, ({ root }) => {
          for (const anchor of elements(root)) if (/Anchor$/.test(anchor.local)) this.moveAnchor(anchor)
          this.moveLinks(root)
        })
        continue
      }
      if (!/\/(?:charts|drawings|diagrams)\//.test(path)) continue
      const source = this.workbook.text(path) ?? ''
      if (!source.includes(name) && !source.includes(name.replaceAll("'", "''"))) continue
      this.edit(path, ({ root }) => (root.local === 'chartSpace' ? this.moveChart(root) : this.moveLinks(root)))
    }
  }

  /** Caixa de texto que mostra uma célula ("=Dados!$B$5"). */
  private moveLinks(root: Markup): void {
    walk(root, (node) => {
      const link = attribute(node, 'textlink')
      if (link) setAttribute(node, 'textlink', this.moveText(link, this.home).text)
    })
  }

  private moveChart(root: Markup): void {
    let broken = false
    walk(root, (node) => {
      const formula = element(node, 'f')
      if (formula) {
        const before = contentOf(formula)
        const moved = this.moveText(before, this.home)
        broken ||= moved.broken
        if (moved.text === before && !this.reaches(before)) return
        setContent(formula, moved.text)
        for (const cache of elements(node)) if (/^(?:num|str)Cache$/.test(cache.local)) this.moveCache(cache, before)
      }
      if (node.local === 'sqref' || node.local === 'fullRef') return
      const link = attribute(node, 'textlink')
      if (link) setAttribute(node, 'textlink', this.moveText(link, this.home).text)
    })
    if (broken) this.report.broken.push('um gráfico')
  }

  /** A área de uma citação simples desta aba. */
  private reaches(formula: string): Area | null {
    const found = tokens(formula)
    const [only] = found
    if (found.length !== 1 || only?.type !== 'reference' || !this.isHome(only.reference.sheet, this.home)) return null
    const area = fullArea(only.reference.start, only.reference.end)
    return this.removed.touches(area.top, area.bottom) ? area : null
  }

  /** Os valores que o gráfico guarda: saem os das linhas removidas, e ele abre certo antes mesmo de recalcular. */
  private moveCache(cache: Markup, formula: string): void {
    const area = this.reaches(formula)
    if (!area || area.left !== area.right || area.bottom >= MAX_ROW) return
    let kept = 0
    const position = new Map<number, number>()
    for (let row = area.top; row <= area.bottom; row += 1) if (!this.removed.has(row)) position.set(row - area.top, kept++)
    for (const point of elements(cache, 'pt')) {
      const next = position.get(Number(attribute(point, 'idx')))
      if (next === undefined) remove(cache, point)
      else setAttribute(point, 'idx', String(next))
    }
    const count = element(cache, 'ptCount')
    if (count) setAttribute(count, 'val', String(kept))
  }

  /* O arquivo inteiro */

  private book(): void {
    const { root } = this.workbook.document
    const names = element(root, 'definedNames')
    for (const node of elements(names, 'definedName')) {
      const before = contentOf(node)
      const next = this.moveName(before)
      if (next.text === before) continue
      const hidden = attribute(node, 'name') === '_xlnm._FilterDatabase'
      if (next.broken && hidden && names) remove(names, node)
      else setContent(node, next.text)
      if (next.broken && !hidden) this.report.broken.push(`o nome "${(attribute(node, 'name') ?? '').replace(/^_xlnm\./, '')}"`)
    }
    if (names && elements(names).length === 0) remove(root, names)
    const formulas = [...this.changes.values()].some((list) => list.size > 0)
    if (formulas) this.recalculate(root)
    this.parts[this.workbook.path] = writePart(this.workbook.document)
    for (const path of Object.keys(this.parts)) if (/pivotCacheDefinition\d*\.xml$/.test(path)) this.moveCacheSource(path)
    const gone = new Set<string>()
    // A ordem de cálculo cita célula por célula: sem ela, o Excel monta outra ao abrir.
    for (const { type, target } of this.workbook.relations(this.workbook.path)) if (type === 'calcChain') gone.add(target)
    for (const path of Object.keys(this.parts)) if (path.startsWith('_xmlsignatures/')) gone.add(path)
    this.report.signature = [...gone].some((path) => path.startsWith('_xmlsignatures/'))
    dropParts(this.parts, gone)
  }

  /** Nos nomes, um endereço sem "$" vale a partir da célula de quem usa o nome: só os fixos andam. */
  private moveName(text: string): { text: string; broken: boolean } {
    let broken = false
    const changed = mapReferences(text, (reference) => {
      const { start, end, prefix } = reference
      if (reference.external || reference.lastSheet !== null || reference.sheet === null || !this.isHome(reference.sheet, this.home)) return null
      if (start.row === null || !start.rowFixed || (end && !end.rowFixed)) return null
      const next = this.moved(reference)
      if (next !== null) return next
      broken = true
      return `${prefix}!#REF!`
    })
    return { text: changed, broken }
  }

  private recalculate(root: Markup): void {
    const known = element(root, 'calcPr')
    if (known) {
      setAttribute(known, 'fullCalcOnLoad', '1')
      return
    }
    const prefix = root.name.slice(0, root.name.length - root.local.length)
    const node: Markup = { name: `${prefix}calcPr`, local: 'calcPr', attrs: [['fullCalcOnLoad', '1']], children: [] }
    const before = /^(?:fileVersion|fileSharing|workbookPr|workbookProtection|bookViews|sheets|functionGroups|externalReferences|definedNames)$/
    const last = root.children.findLastIndex((item) => typeof item !== 'string' && before.test(item.local))
    root.children.splice(last + 1, 0, node)
  }

  private moveCacheSource(path: string): void {
    this.edit(path, ({ root }) => {
      const source = element(element(root, 'cacheSource'), 'worksheetSource')
      if (!source || attribute(source, 'r:id') !== undefined) return
      const named = attribute(source, 'name') !== undefined
      if (!named && !this.isHome(attribute(source, 'sheet') ?? '', this.home)) return
      if (!named) this.moveRef(source, 'ref', root, [])
      setAttribute(root, 'refreshOnLoad', '1')
      this.report.pivots += 1
    })
  }
}

/** `twins`: cada linha que sai e a igual a ela que fica. O `workbook` é mudado por dentro: não serve para mais nada depois. */
export function removeRows(workbook: Workbook, sheet: SheetRef, twins: ReadonlyMap<number, number>): { parts: Parts; report: RemovalReport; inheritors: ReadonlySet<string> } {
  const remover = new RowRemover(workbook, sheet, twins)
  const parts = remover.run()
  return { parts, report: remover.report, inheritors: remover.inheritors }
}
