/**
 * Desenhos do Office 97 a 2003 ([MS-ODRAW], "Escher"), comuns ao Word, ao Excel e ao PowerPoint: formas com
 * propriedades numeradas, em grupos, e as figuras do arquivo.
 */
import { Bytes, hexOf, type Unpackers } from './bytes'

export interface DrawRecord {
  type: number
  instance: number
  version: number
  data: Bytes
  /** Onde os dados começam, no fluxo em que o registro foi lido. */
  start: number
}

/** Registros encostados um no outro, a partir do começo. O que passa do fim do arquivo é ignorado. */
export function* recordsOf(source: Bytes, from = 0, to = source.length): Generator<DrawRecord> {
  let at = from
  while (at + 8 <= to) {
    const head = source.u16(at)
    const size = source.u32(at + 4)
    if (at + 8 + size > to) return
    yield { type: source.u16(at + 2), instance: head >> 4, version: head & 0xf, data: new Bytes(source.slice(at + 8, size)), start: at + 8 }
    at += 8 + size
  }
}

export const recordIn = (source: Bytes | undefined, type: number): DrawRecord | undefined => {
  if (source) for (const record of recordsOf(source)) if (record.type === type) return record
  return undefined
}

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

const rectAt = (data: Bytes, at = 0): Rect => ({ left: data.i32(at), top: data.i32(at + 4), right: data.i32(at + 8), bottom: data.i32(at + 12) })

export interface DrawShape {
  id: number
  /** Número da forma pronta (1: retângulo, 3: elipse, 202: caixa de texto). */
  preset: number
  flipH: boolean
  flipV: boolean
  background: boolean
  props: ReadonlyMap<number, number>
  complex: ReadonlyMap<number, Uint8Array>
  /** Lugar dentro do grupo, nas medidas dele. */
  child?: Rect
  /** Lugar dado pelo programa (cada um grava de um jeito). */
  anchor?: Bytes
  textbox?: Bytes
  client?: Bytes
  /** Grupo: as medidas de dentro e as formas. */
  group?: { space: Rect; shapes: DrawShape[] }
}

function readProps(record: DrawRecord, props: Map<number, number>, complex: Map<number, Uint8Array>): void {
  const { data, instance } = record
  let at = instance * 6
  for (let index = 0; index < instance && index * 6 + 6 <= data.length; index += 1) {
    const id = data.u16(index * 6)
    const value = data.u32(index * 6 + 2)
    props.set(id & 0x3fff, value)
    if ((id & 0x8000) === 0) continue
    complex.set(id & 0x3fff, data.slice(at, value))
    at += value
  }
}

function readShape(container: Bytes): { shape: DrawShape; patriarch: boolean; deleted: boolean } | null {
  const props = new Map<number, number>()
  const complex = new Map<number, Uint8Array>()
  const shape: DrawShape = { id: 0, preset: 0, flipH: false, flipV: false, background: false, props, complex }
  let flags = -1
  for (const record of recordsOf(container)) {
    const { data } = record
    switch (record.type) {
      case 0xf009:
        shape.group = { space: rectAt(data), shapes: [] }
        break
      case 0xf00a:
        shape.id = data.u32(0)
        flags = data.u32(4)
        shape.preset = record.instance
        shape.flipH = (flags & 0x40) !== 0
        shape.flipV = (flags & 0x80) !== 0
        shape.background = (flags & 0x400) !== 0
        break
      case 0xf00b:
      case 0xf121:
      case 0xf122:
        readProps(record, props, complex)
        break
      case 0xf00d:
        shape.textbox = data
        break
      case 0xf00f:
        shape.child = rectAt(data)
        break
      case 0xf010:
        shape.anchor = data
        break
      case 0xf011:
        shape.client = data
        break
      default:
        break
    }
  }
  return flags === -1 ? null : { shape, patriarch: (flags & 4) !== 0, deleted: (flags & 8) !== 0 }
}

/** Aparência que vale para todas as formas do arquivo, quando elas não dizem outra coisa. */
export function defaultProps(group: Bytes | undefined): ReadonlyMap<number, number> {
  const props = new Map<number, number>()
  if (group) for (const record of recordsOf(group)) if (record.type === 0xf00b || record.type === 0xf122) readProps(record, props, new Map())
  return props
}

/** O que a forma diz, por cima do que ela segue. Os sim ou não de um mesmo número são somados bit a bit. */
export function inheritProps(own: ReadonlyMap<number, number>, base: ReadonlyMap<number, number>): Map<number, number> {
  const props = new Map(base)
  for (const [id, value] of own) {
    const known = base.get(id)
    if ((id & 0x3f) !== 0x3f || known === undefined) props.set(id, value)
    else {
      const said = value >>> 16
      props.set(id, (((said | (known >>> 16)) << 16) | (value & said) | (known & ~said & 0xffff)) >>> 0)
    }
  }
  return props
}

/** Grupos dentro de grupos: além disto, o arquivo foi armado para estourar a pilha. */
const MAX_GROUPS = 40

function readGroup(container: Bytes, depth: number): DrawShape | null {
  let group: DrawShape | null = null
  if (depth > MAX_GROUPS) return null
  for (const record of recordsOf(container)) {
    if (record.type === 0xf004) {
      const read = readShape(record.data)
      if (!read || read.deleted) continue
      // A primeira forma do grupo é o próprio grupo.
      if (group) group.group?.shapes.push(read.shape)
      else group = { ...read.shape, group: read.shape.group ?? { space: { left: 0, top: 0, right: 0, bottom: 0 }, shapes: [] } }
    } else if (record.type === 0xf003 && group) {
      const inner = readGroup(record.data, depth + 1)
      if (inner) group.group?.shapes.push(inner)
    }
  }
  return group
}

/** As formas de um desenho (uma página, um slide), de trás para a frente, e a do fundo, quando há. */
export function readDrawing(container: Bytes): { shapes: DrawShape[]; background: DrawShape | null } {
  const shapes: DrawShape[] = []
  let background: DrawShape | null = null
  for (const record of recordsOf(container)) {
    if (record.type === 0xf003) shapes.push(...(readGroup(record.data, 0)?.group?.shapes ?? []))
    else if (record.type === 0xf004) {
      const read = readShape(record.data)
      if (read?.shape.background) background = read.shape
    }
  }
  return { shapes, background }
}

/** Uma forma solta (a figura no meio do texto do Word). */
export const readSingleShape = (container: Bytes): DrawShape | null => readShape(container)?.shape ?? null

/* Propriedades */

/** Número com 16 bits de casas binárias (ângulos, partes de um inteiro). */
export const fixed = (value: number | undefined): number => (value === undefined ? 0 : (value | 0) / 65_536)

/**
 * Sim ou não gravados em bits, com outro bit dizendo se vale: sem ele, quem manda é o padrão. `bit` é o do valor; o de
 * "vale" fica 16 acima.
 */
export function boolProp(props: ReadonlyMap<number, number>, id: number, bit: number): boolean | undefined {
  const value = props.get(id)
  return value === undefined || (value & (1 << (bit + 16))) === 0 ? undefined : (value & (1 << bit)) !== 0
}

/** Deitada (entre 45° e 135°), a forma guarda o lugar que ocupa já girada; aqui, o dela antes de girar. */
export function uprightRect(rect: Rect, rotation: number): Rect {
  const angle = ((rotation % 180) + 180) % 180
  if (angle < 45 || angle >= 135) return rect
  const [x, y] = [(rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2]
  const [width, height] = [rect.bottom - rect.top, rect.right - rect.left]
  return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 }
}

export const PROP = {
  rotation: 0x4,
  textId: 0x80,
  textLeft: 0x81,
  textTop: 0x82,
  textRight: 0x83,
  textBottom: 0x84,
  wrap: 0x85,
  anchorText: 0x87,
  textFlow: 0x88,
  cropTop: 0x100,
  cropBottom: 0x101,
  cropLeft: 0x102,
  cropRight: 0x103,
  picture: 0x104,
  geoLeft: 0x140,
  geoTop: 0x141,
  geoRight: 0x142,
  geoBottom: 0x143,
  vertices: 0x145,
  segments: 0x146,
  adjust: 0x147,
  fillType: 0x180,
  fillColor: 0x181,
  fillOpacity: 0x182,
  fillBack: 0x183,
  fillPicture: 0x186,
  fillAngle: 0x18b,
  fillFocus: 0x18c,
  fillLeft: 0x18d,
  fillTop: 0x18e,
  fillRight: 0x18f,
  fillBottom: 0x190,
  fillStops: 0x197,
  fillBits: 0x1bf,
  lineColor: 0x1c0,
  lineWidth: 0x1cb,
  lineDash: 0x1ce,
  lineStart: 0x1d0,
  lineEnd: 0x1d1,
  lineBits: 0x1ff,
  master: 0x301,
  shapeBits: 0x3bf,
} as const

/**
 * Degradê no formato atual, ou vazio quando o fundo não é um. O foco diz onde fica a última cor (100: no fim; 0: no
 * começo; no meio, a primeira volta a aparecer do outro lado), e negativo inverte as duas. O ângulo gira ao contrário
 * do atual e parte de cima (conferido com os degradês do PowerPoint 16 gravados nos dois formatos).
 */
export function gradientXml(shape: DrawShape, props: ReadonlyMap<number, number>, colors: { fore: string; back: string; of: (value: number) => string }, alpha = ''): string {
  const type = props.get(PROP.fillType) ?? 0
  if (type < 4 || type > 8) return ''
  let list = [{ at: 0, color: colors.fore }, { at: 1, color: colors.back }]
  const written = shape.props.has(PROP.fillStops) ? shape.complex.get(PROP.fillStops) : undefined
  if (written && written.length >= 6 + 16) {
    const data = new Bytes(written)
    const count = Math.min(data.u16(0), 32, Math.floor((data.length - 6) / 8))
    if (count >= 2) list = Array.from({ length: count }, (_, index) => ({ color: colors.of(data.u32(6 + index * 8)), at: Math.min(1, Math.max(0, fixed(data.u32(10 + index * 8)))) }))
  }
  const focus = Math.max(-100, Math.min(100, (props.get(PROP.fillFocus) ?? 0) | 0))
  if (focus < 0) list = list.map((stop) => ({ ...stop, at: 1 - stop.at }))
  const last = Math.abs(focus) / 100
  const stops = [...(last > 0 ? list.map((stop) => ({ ...stop, at: stop.at * last })) : []), ...(last < 1 ? list.map((stop) => ({ ...stop, at: 1 - stop.at * (1 - last) })) : [])].sort((one, other) => one.at - other.at)
  const angle = (((90 - fixed(props.get(PROP.fillAngle))) % 360) + 360) % 360
  const share = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 100_000)
  const side = (id: number) => fixed(props.get(id))
  const way = type === 5 || type === 6 ? `<a:path path="rect"><a:fillToRect l="${share(side(PROP.fillLeft))}" t="${share(side(PROP.fillTop))}" r="${share(1 - side(PROP.fillRight))}" b="${share(1 - side(PROP.fillBottom))}"/></a:path>` : `<a:lin ang="${Math.round(angle * 60_000)}"/>`
  return `<a:gradFill><a:gsLst>${stops.map((stop) => `<a:gs pos="${share(stop.at)}"><a:srgbClr val="${stop.color}">${alpha}</a:srgbClr></a:gs>`).join('')}</a:gsLst>${way}</a:gradFill>`
}

/** Formas prontas com o nome que elas têm no formato atual. As outras viram a caixa em que cabem. */
const PRESETS: Record<number, string> = {
  1: 'rect',
  2: 'roundRect',
  3: 'ellipse',
  4: 'diamond',
  5: 'triangle',
  6: 'rtTriangle',
  7: 'parallelogram',
  8: 'trapezoid',
  9: 'hexagon',
  10: 'octagon',
  11: 'plus',
  12: 'star5',
  13: 'rightArrow',
  15: 'homePlate',
  20: 'line',
  32: 'straightConnector1',
  33: 'bentConnector2',
  34: 'bentConnector3',
  35: 'bentConnector4',
  36: 'bentConnector5',
  37: 'curvedConnector2',
  38: 'curvedConnector3',
  39: 'curvedConnector4',
  40: 'curvedConnector5',
  55: 'chevron',
  56: 'pentagon',
  66: 'leftArrow',
  67: 'downArrow',
  68: 'upArrow',
  69: 'leftRightArrow',
  110: 'flowChartDecision',
  111: 'flowChartInputOutput',
  116: 'flowChartTerminator',
  120: 'flowChartConnector',
  176: 'flowChartAlternateProcess',
}

export const presetName = (shape: DrawShape): string => PRESETS[shape.preset] ?? 'rect'

/** O contorno de uma forma livre, no XML do formato atual; `null` quando ela não tem um próprio. */
export function customGeometry(shape: DrawShape): string | null {
  const vertices = shape.complex.get(PROP.vertices)
  if (!vertices || vertices.length < 6) return null
  const data = new Bytes(vertices)
  // "0xfff0" quer dizer pontos de 4 bytes (dois números de 16 bits).
  const small = data.u16(4) === 0xfff0 || data.u16(4) === 4
  const step = small ? 4 : 8
  const count = Math.min(data.u16(0), Math.floor((data.length - 6) / step))
  const points = Array.from({ length: count }, (_, index) => {
    const at = 6 + index * step
    return small ? { x: data.i16(at), y: data.i16(at + 2) } : { x: data.i32(at), y: data.i32(at + 4) }
  })
  const left = (shape.props.get(PROP.geoLeft) ?? 0) | 0
  const top = (shape.props.get(PROP.geoTop) ?? 0) | 0
  const width = ((shape.props.get(PROP.geoRight) ?? 21_600) | 0) - left
  const height = ((shape.props.get(PROP.geoBottom) ?? 21_600) | 0) - top
  if (width <= 0 || height <= 0 || points.length < 2) return null
  let at = 0
  const take = () => {
    const point = points[at] ?? { x: left, y: top }
    at += 1
    return `<a:pt x="${point.x - left}" y="${point.y - top}"/>`
  }
  const path: string[] = []
  const segments = shape.complex.get(PROP.segments)
  if (segments && segments.length > 6) {
    const list = new Bytes(segments)
    const total = Math.min(list.u16(0), Math.floor((list.length - 6) / 2))
    for (let index = 0; index < total && at <= points.length; index += 1) {
      const segment = list.u16(6 + index * 2)
      const times = segment & 0x1fff
      switch (segment >> 13) {
        case 0:
          for (let time = 0; time < Math.max(1, times) && at < points.length; time += 1) path.push(`<a:lnTo>${take()}</a:lnTo>`)
          break
        case 1:
          for (let time = 0; time < Math.max(1, times) && at + 2 < points.length; time += 1) path.push(`<a:cubicBezTo>${take()}${take()}${take()}</a:cubicBezTo>`)
          break
        case 2:
          path.push(`<a:moveTo>${take()}</a:moveTo>`)
          break
        case 3:
          path.push('<a:close/>')
          break
        default:
          break
      }
    }
  } else {
    path.push(`<a:moveTo>${take()}</a:moveTo>`)
    while (at < points.length) path.push(`<a:lnTo>${take()}</a:lnTo>`)
  }
  return `<a:custGeom><a:pathLst><a:path w="${width}" h="${height}">${path.join('')}</a:path></a:pathLst></a:custGeom>`
}

/* Figuras */

export interface LegacyImage {
  bytes: Uint8Array
  extension: string
}

const BLIPS: Record<number, { extension: string; metafile?: boolean }> = {
  0xf01a: { extension: 'emf', metafile: true },
  0xf01b: { extension: 'wmf', metafile: true },
  0xf01c: { extension: 'pict', metafile: true },
  0xf01d: { extension: 'jpg' },
  0xf01e: { extension: 'png' },
  0xf01f: { extension: 'dib' },
  0xf029: { extension: 'tiff' },
  0xf02a: { extension: 'jpg' },
}

/** Figura gravada depois de uma ou duas impressões digitais de 16 bytes (o número do registro diz quantas). */
function readBlip(record: DrawRecord, { inflate }: Pick<Unpackers, 'inflate'>): LegacyImage | null {
  const kind = BLIPS[record.type]
  if (!kind) return null
  const marks = (record.instance & 1) !== 0 ? 32 : 16
  if (kind.metafile) {
    const { data } = record
    const compressed = data.length > marks + 34 && data.u8(marks + 32) === 0
    const body = data.bytes.subarray(marks + 34)
    try {
      return { bytes: compressed ? inflate(body) : body, extension: kind.extension }
    } catch {
      return null
    }
  }
  const body = record.data.bytes.subarray(marks + 1)
  return kind.extension === 'dib' ? { bytes: bitmapFile(body), extension: 'bmp' } : { bytes: body, extension: kind.extension }
}

/** Bitmap do Windows sem o cabeçalho de arquivo: ele é refeito. */
function bitmapFile(dib: Uint8Array): Uint8Array {
  const data = new Bytes(dib)
  if (dib.length < 40) return dib
  const depth = data.u16(14)
  const colors = depth <= 8 ? data.u32(32) || 2 ** depth : data.u32(16) === 3 ? 3 : 0
  const file = new Uint8Array(14 + dib.length)
  const view = new DataView(file.buffer)
  view.setUint16(0, 0x4d42, true)
  view.setUint32(2, file.length, true)
  view.setUint32(10, 14 + data.u32(0) + colors * 4, true)
  file.set(dib, 14)
  return file
}

/** Uma entrada da lista de figuras: a figura vem dentro dela ou em outro fluxo, na posição que ela diz. */
export function readBlipEntry(record: DrawRecord, delayed: Uint8Array | null, unpack: Pick<Unpackers, 'inflate'>): LegacyImage | null {
  if (record.type !== 0xf007) return readBlip(record, unpack)
  const { data } = record
  if (data.length < 36) return null
  const inner = 36 + data.u8(33)
  for (const blip of recordsOf(data, inner)) return readBlip(blip, unpack)
  const at = data.u32(28)
  if (!delayed || at === 0xffffffff || at + 8 > delayed.length) return null
  const source = new Bytes(delayed)
  for (const blip of recordsOf(source, at)) return readBlip(blip, unpack)
  return null
}

/** A lista de figuras do arquivo, na ordem dos números com que as formas as citam (a partir de 1). */
export function readBlipStore(group: Bytes | undefined, delayed: Uint8Array | null, unpack: Pick<Unpackers, 'inflate'>): Array<() => LegacyImage | null> {
  const store = recordIn(group, 0xf001)
  return store ? [...recordsOf(store.data)].map((record) => () => readBlipEntry(record, delayed, unpack)) : []
}

/** Recorte da figura, no XML do formato atual (milésimos de um por cento). */
export function cropRect(props: ReadonlyMap<number, number>): string {
  const side = (id: number) => Math.round(fixed(props.get(id)) * 100_000)
  const [left, top, right, bottom] = [side(PROP.cropLeft), side(PROP.cropTop), side(PROP.cropRight), side(PROP.cropBottom)]
  return left === 0 && top === 0 && right === 0 && bottom === 0 ? '' : `<a:srcRect l="${left}" t="${top}" r="${right}" b="${bottom}"/>`
}

/* O mesmo no XML atual, comum aos três programas */

export const NO_FILL = '<a:noFill/>'
export const solid = (color: string): string => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`
/** Formas que são só um traço: sem fundo. */
export const STRAIGHT = new Set([20, 32, 33, 34, 35, 36, 37, 38, 39, 40])

/** Cor de forma: escrita, da paleta do slide ou feita a partir de outra (mais clara, mais escura). */
export function colorOf(value: number | undefined, colors: readonly string[], fallback: string, other = fallback): string {
  if (value === undefined) return fallback
  if ((value & 0x0800_0000) !== 0) return colors[value & 0xff] ?? fallback
  if ((value & 0x1000_0000) !== 0) {
    const share = ((value >> 16) & 0xff) / 255
    const change = (value >> 8) & 0xf
    if (change !== 1 && change !== 2) return other
    return [0, 2, 4]
      .map((at) => Number.parseInt(other.slice(at, at + 2), 16))
      .map((channel) => Math.round(change === 1 ? channel * share : 255 - (255 - channel) * share))
      .map((channel) => channel.toString(16).padStart(2, '0'))
      .join('')
  }
  return hexOf(value)
}

const DASHES = ['solid', 'sysDash', 'sysDot', 'sysDashDot', 'sysDashDotDot', 'dot', 'dash', 'lgDash', 'dashDot', 'lgDashDot', 'lgDashDotDot']

export function lineXml(props: ReadonlyMap<number, number>, colors: readonly string[]): string {
  if (boolProp(props, PROP.lineBits, 3) === false) return `<a:ln>${NO_FILL}</a:ln>`
  const color = colorOf(props.get(PROP.lineColor), colors, '000000')
  const end = (name: string, id: number) => ((props.get(id) ?? 0) === 0 ? '' : `<a:${name} type="triangle"/>`)
  return `<a:ln w="${props.get(PROP.lineWidth) ?? 9525}">${solid(color)}<a:prstDash val="${DASHES[props.get(PROP.lineDash) ?? 0] ?? 'solid'}"/>${end('headEnd', PROP.lineStart)}${end('tailEnd', PROP.lineEnd)}</a:ln>`
}

/** Quanto o canto do retângulo arredondado entra: 21600 é o lado inteiro. */
export function roundness(shape: DrawShape, props: ReadonlyMap<number, number>): string {
  if (shape.preset !== 2) return ''
  const share = Math.round(((props.get(PROP.adjust) ?? 3600) / 21_600) * 100_000)
  return `<a:avLst><a:gd name="adj" fmla="val ${Math.min(50_000, Math.max(0, share))}"/></a:avLst>`
}

export function bodyXml(props: ReadonlyMap<number, number>): string {
  const side = (name: string, id: number, fallback: number) => ` ${name}="${props.get(id) ?? fallback}"`
  const anchor = ['t', 'ctr', 'b'][(props.get(PROP.anchorText) ?? 0) % 3] ?? 't'
  const flow = props.get(PROP.textFlow) ?? 0
  const vertical = flow === 2 ? ' vert="vert270"' : flow === 1 || flow === 3 || flow === 5 ? ' vert="vert"' : ''
  return `<a:bodyPr${side('lIns', PROP.textLeft, 91_440)}${side('tIns', PROP.textTop, 45_720)}${side('rIns', PROP.textRight, 91_440)}${side('bIns', PROP.textBottom, 45_720)} anchor="${anchor}" wrap="${props.get(PROP.wrap) === 2 ? 'none' : 'square'}"${vertical}/>`
}

/** Fundo liso ou em degradê. */
export function fillXml(shape: DrawShape, props: ReadonlyMap<number, number>, colors: readonly string[]): string {
  if (boolProp(props, PROP.fillBits, 4) === false) return NO_FILL
  const fore = colorOf(props.get(PROP.fillColor), colors, 'ffffff')
  const opacity = fixed(props.get(PROP.fillOpacity) ?? 0x10000)
  const alpha = opacity < 1 ? `<a:alpha val="${Math.round(opacity * 100_000)}"/>` : ''
  const of = (value: number) => colorOf(value, colors, 'ffffff', fore)
  return gradientXml(shape, props, { fore, back: of(props.get(PROP.fillBack) ?? 0xffffff), of }, alpha) || `<a:solidFill><a:srgbClr val="${fore}">${alpha}</a:srgbClr></a:solidFill>`
}
