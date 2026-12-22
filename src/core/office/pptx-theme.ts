/** Cores, preenchimentos e formas do PowerPoint (DrawingML), já no que o PDF desenha. */
import type { Gradient } from './ops'
import { at, child, childrenOf, find, num, type XmlNode } from './xml'

export interface Paint {
  /** No degradê, a cor do meio: é a que vale onde ele não pode ser desenhado. */
  color: string
  opacity: number
  gradient?: Gradient
}

const PRESET: Record<string, string> = { black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', gray: '808080', orange: 'ffa500', purple: '800080' }

type Rgb = [number, number, number]

const toRgb = (hex: string): Rgb => [0, 2, 4].map((from) => Number.parseInt(hex.slice(from, from + 2), 16) / 255) as Rgb
const toHex = (rgb: Rgb) => `#${rgb.map((value) => Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, '0')).join('')}`

function toHsl([r, g, b]: Rgb): Rgb {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h / 6, s, l]
}

function fromHsl([h, s, l]: Rgb): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h * 6) % 2) - 1))
  const m = l - c / 2
  const sector = Math.floor(h * 6) % 6
  const [r, g, b] = ([[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]] as const)[sector] ?? [0, 0, 0]
  return [r + m, g + m, b + m]
}

export class Theme {
  private readonly colors = new Map<string, string>()
  private map: Readonly<Record<string, string>> = {}
  readonly major: string
  readonly minor: string

  constructor(root: XmlNode | null, clrMap: XmlNode | undefined) {
    const scheme = find(root ?? undefined, 'clrScheme')
    for (const node of scheme?.children ?? []) {
      const [value] = node.children
      this.colors.set(node.name, (value?.attrs.lastClr ?? value?.attrs.val ?? '000000').toLowerCase())
    }
    this.map = clrMap?.attrs ?? {}
    const fonts = find(root ?? undefined, 'fontScheme')
    this.major = at(fonts, 'majorFont', 'latin')?.attrs.typeface || 'Calibri'
    this.minor = at(fonts, 'minorFont', 'latin')?.attrs.typeface || 'Calibri'
  }

  font(face: string | undefined): string | undefined {
    if (!face) return undefined
    if (face.startsWith('+mj')) return this.major
    return face.startsWith('+mn') ? this.minor : face
  }

  /** Cor de dentro de um preenchimento, traço ou texto; `placeholder` é a cor do estilo da forma (phClr). */
  paint(holder: XmlNode | undefined, placeholder?: string): Paint | undefined {
    const node = holder?.children.find((item) => /Clr$/.test(item.name))
    if (!node) return undefined
    let hex: string | undefined
    if (node.name === 'srgbClr') hex = node.attrs.val?.toLowerCase()
    else if (node.name === 'sysClr') hex = node.attrs.lastClr?.toLowerCase() ?? '000000'
    else if (node.name === 'prstClr') hex = PRESET[node.attrs.val ?? ''] ?? '000000'
    else if (node.name === 'schemeClr') {
      const name = node.attrs.val ?? ''
      hex = name === 'phClr' ? placeholder?.slice(1) : this.colors.get(this.map[name] ?? ({ bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' } as Record<string, string>)[name] ?? name)
    }
    if (!hex || !/^[0-9a-f]{6}$/.test(hex)) return undefined
    let rgb = toRgb(hex)
    let opacity = 1
    for (const change of node.children) {
      const value = (num(change.attrs.val) ?? 100_000) / 100_000
      switch (change.name) {
        case 'lumMod':
        case 'lumOff': {
          const [h, s, l] = toHsl(rgb)
          rgb = fromHsl([h, s, Math.min(1, Math.max(0, change.name === 'lumMod' ? l * value : l + value))])
          break
        }
        case 'shade':
          rgb = rgb.map((channel) => channel * value) as Rgb
          break
        case 'tint':
          rgb = rgb.map((channel) => channel * value + (1 - value)) as Rgb
          break
        case 'alpha':
          opacity = value
          break
        default:
          break
      }
    }
    return { color: toHex(rgb), opacity }
  }

  /** Preenchimento liso ou em degradê. `null` é "sem preenchimento" dito pelo arquivo. */
  fill(holder: XmlNode | undefined, placeholder?: string): Paint | null | undefined {
    for (const node of holder?.children ?? []) {
      if (node.name === 'noFill') return null
      if (node.name === 'solidFill') return this.paint(node, placeholder)
      if (node.name === 'gradFill') {
        const stops = childrenOf(child(node, 'gsLst'), 'gs')
          .flatMap((stop) => {
            const paint = this.paint(stop, placeholder)
            return paint ? [{ ...paint, at: Math.min(1, Math.max(0, (num(stop.attrs.pos) ?? 0) / 100_000)) }] : []
          })
          .sort((one, other) => one.at - other.at)
        const [first] = stops
        const last = stops.at(-1)
        if (!first || !last) return undefined
        const a = toRgb(first.color.slice(1))
        const b = toRgb(last.color.slice(1))
        const opacity = (first.opacity + last.opacity) / 2
        const flat = { color: toHex([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]), opacity }
        if (opacity < 1 || stops.length < 2) return flat
        const path = child(node, 'path')
        const inner = child(path, 'fillToRect')?.attrs
        const share = (value: string | undefined) => (num(value) ?? 0) / 100_000
        const from = path && { x: (share(inner?.l) + 1 - share(inner?.r)) / 2, y: (share(inner?.t) + 1 - share(inner?.b)) / 2 }
        return { ...flat, gradient: { stops: stops.map((stop) => ({ at: stop.at, color: stop.color })), angle: (num(child(node, 'lin')?.attrs.ang) ?? 0) / 60_000, ...(from && { from }) } }
      }
      if (node.name === 'pattFill') return this.paint(child(node, 'fgClr'), placeholder)
    }
    return undefined
  }
}

/** O que vai na operação de desenho, a partir do preenchimento e do contorno. */
export const fillOf = (paint: Paint | null | undefined): { fill?: string; gradient?: Gradient; opacity?: number } =>
  paint ? { fill: paint.color, ...(paint.gradient && { gradient: paint.gradient }), ...(paint.opacity < 1 && { opacity: paint.opacity }) } : {}

/** Traços e vãos, em larguras da linha. */
const DASHES: Record<string, readonly number[]> = { sysDot: [1, 1], sysDash: [3, 1], dot: [1, 3], dash: [4, 3], lgDash: [8, 3], dashDot: [4, 3, 1, 3], lgDashDot: [8, 3, 1, 3], lgDashDotDot: [8, 3, 1, 3, 1, 3], sysDashDot: [3, 1, 1, 1], sysDashDotDot: [3, 1, 1, 1, 1, 1] }

export function dashOf(line: XmlNode | undefined, width: number): { dash?: readonly number[] } {
  const dash = DASHES[child(line, 'prstDash')?.attrs.val ?? '']
  return dash ? { dash: dash.map((part) => part * width) } : {}
}

/* Formas */

const point = (x: number, y: number) => `${x.toFixed(2)} ${y.toFixed(2)}`
const polygon = (points: ReadonlyArray<readonly [number, number]>, w: number, h: number) => `M ${points.map(([x, y]) => point(x * w, y * h)).join(' L ')} Z`

const POLYGONS: Record<string, ReadonlyArray<readonly [number, number]>> = {
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  rtTriangle: [[0, 0], [1, 1], [0, 1]],
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  flowChartDecision: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  parallelogram: [[0.25, 0], [1, 0], [0.75, 1], [0, 1]],
  flowChartInputOutput: [[0.2, 0], [1, 0], [0.8, 1], [0, 1]],
  trapezoid: [[0.25, 0], [0.75, 0], [1, 1], [0, 1]],
  pentagon: [[0.5, 0], [1, 0.38], [0.81, 1], [0.19, 1], [0, 0.38]],
  hexagon: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
  octagon: [[0.29, 0], [0.71, 0], [1, 0.29], [1, 0.71], [0.71, 1], [0.29, 1], [0, 0.71], [0, 0.29]],
  rightArrow: [[0, 0.25], [0.6, 0.25], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.75], [0, 0.75]],
  leftArrow: [[1, 0.25], [0.4, 0.25], [0.4, 0], [0, 0.5], [0.4, 1], [0.4, 0.75], [1, 0.75]],
  upArrow: [[0.25, 1], [0.25, 0.4], [0, 0.4], [0.5, 0], [1, 0.4], [0.75, 0.4], [0.75, 1]],
  downArrow: [[0.25, 0], [0.25, 0.6], [0, 0.6], [0.5, 1], [1, 0.6], [0.75, 0.6], [0.75, 0]],
  leftRightArrow: [[0, 0.5], [0.25, 0], [0.25, 0.25], [0.75, 0.25], [0.75, 0], [1, 0.5], [0.75, 1], [0.75, 0.75], [0.25, 0.75], [0.25, 1]],
  chevron: [[0, 0], [0.7, 0], [1, 0.5], [0.7, 1], [0, 1], [0.3, 0.5]],
  homePlate: [[0, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0, 1]],
  plus: [[0.33, 0], [0.67, 0], [0.67, 0.33], [1, 0.33], [1, 0.67], [0.67, 0.67], [0.67, 1], [0.33, 1], [0.33, 0.67], [0, 0.67], [0, 0.33], [0.33, 0.33]],
  star5: [[0.5, 0], [0.62, 0.38], [1, 0.38], [0.69, 0.62], [0.81, 1], [0.5, 0.76], [0.19, 1], [0.31, 0.62], [0, 0.38], [0.38, 0.38]],
}

function roundRect(w: number, h: number, radius: number): string {
  const r = Math.min(radius, w / 2, h / 2)
  const k = r * 0.5523
  return `M ${point(r, 0)} L ${point(w - r, 0)} C ${point(w - r + k, 0)} ${point(w, r - k)} ${point(w, r)} L ${point(w, h - r)} C ${point(w, h - r + k)} ${point(w - r + k, h)} ${point(w - r, h)} L ${point(r, h)} C ${point(r - k, h)} ${point(0, h - r + k)} ${point(0, h - r)} L ${point(0, r)} C ${point(0, r - k)} ${point(r - k, 0)} ${point(r, 0)} Z`
}

function customPath(geometry: XmlNode, w: number, h: number): string | null {
  const paths = childrenOf(child(geometry, 'pathLst'), 'path').map((path) => {
    const sx = w / Math.max(1, num(path.attrs.w) ?? w)
    const sy = h / Math.max(1, num(path.attrs.h) ?? h)
    let x = 0
    let y = 0
    const points = (node: XmlNode) => childrenOf(node, 'pt').map((pt) => [(num(pt.attrs.x) ?? 0) * sx, (num(pt.attrs.y) ?? 0) * sy] as const)
    return path.children
      .map((node) => {
        const list = points(node)
        const last = list.at(-1)
        if (last) [x, y] = last
        const text = list.map(([px, py]) => point(px, py)).join(' ')
        switch (node.name) {
          case 'moveTo':
            return `M ${text}`
          case 'lnTo':
            return `L ${text}`
          case 'cubicBezTo':
            return `C ${text}`
          case 'quadBezTo':
            return `Q ${text}`
          case 'close':
            return 'Z'
          case 'arcTo': {
            const rx = (num(node.attrs.wR) ?? 0) * sx
            const ry = (num(node.attrs.hR) ?? 0) * sy
            const start = ((num(node.attrs.stAng) ?? 0) / 60_000) * (Math.PI / 180)
            const sweep = ((num(node.attrs.swAng) ?? 0) / 60_000) * (Math.PI / 180)
            const cx = x - rx * Math.cos(start)
            const cy = y - ry * Math.sin(start)
            const steps = Math.max(2, Math.ceil(Math.abs(sweep) / 0.35))
            const arc = Array.from({ length: steps }, (_, index) => {
              const angle = start + (sweep * (index + 1)) / steps
              x = cx + rx * Math.cos(angle)
              y = cy + ry * Math.sin(angle)
              return `L ${point(x, y)}`
            })
            return arc.join(' ')
          }
          default:
            return ''
        }
      })
      .join(' ')
  })
  const d = paths.join(' ').trim()
  return d === '' ? null : d
}

type Point = readonly [number, number]

/** Linha: reta entre os cantos ou, no conector, por `d`. `near` são os pontos vizinhos das pontas: a direção das setas. */
export type Shape = { kind: 'rect' } | { kind: 'ellipse' } | { kind: 'line'; d?: string; near?: readonly [Point, Point] } | { kind: 'path'; d: string }

/** Conectores em cotovelo e em curva: saem na horizontal e viram onde o ajuste diz (em geral, no meio). */
function connector(name: string, preset: XmlNode | undefined, w: number, h: number): Shape {
  const guides = childrenOf(child(preset, 'avLst'), 'gd')
  const adjust = (index: number) => {
    const guide = /val (-?\d+)/.exec(guides.find((node) => node.attrs.name === `adj${index}`)?.attrs.fmla ?? '')
    return guide ? Number(guide[1]) / 100_000 : 0.5
  }
  const [a, b, c] = [w * adjust(1), h * adjust(2), w * adjust(3)]
  if (name === 'curvedConnector2') return { kind: 'line', d: `M 0 0 C ${point(w / 2, 0)} ${point(w, h / 2)} ${point(w, h)}`, near: [[w / 2, 0], [w, h / 2]] }
  if (name === 'curvedConnector3') return { kind: 'line', d: `M 0 0 C ${point(a / 2, 0)} ${point(a, h / 4)} ${point(a, h / 2)} C ${point(a, (h * 3) / 4)} ${point((w + a) / 2, h)} ${point(w, h)}`, near: [[a / 2, 0], [(w + a) / 2, h]] }
  const turns: Record<string, Point[]> = { 2: [[w, 0]], 3: [[a, 0], [a, h]], 4: [[a, 0], [a, b], [w, b]], 5: [[a, 0], [a, b], [c, b], [c, h]] }
  const middle = turns[name.slice(-1)]
  const [first] = middle ?? []
  const last = middle?.at(-1)
  if (!middle || !first || !last) return { kind: 'line' }
  return { kind: 'line', d: `M 0 0 ${[...middle, [w, h] as const].map(([x, y]) => `L ${point(x, y)}`).join(' ')}`, near: [first, last] }
}

export function shapeOf(spPr: XmlNode | undefined, w: number, h: number): Shape {
  const custom = child(spPr, 'custGeom')
  if (custom) {
    const d = customPath(custom, w, h)
    return d ? { kind: 'path', d } : { kind: 'rect' }
  }
  const preset = child(spPr, 'prstGeom')
  const name = preset?.attrs.prst ?? 'rect'
  if (name === 'ellipse' || name === 'flowChartConnector') return { kind: 'ellipse' }
  if (name === 'line' || name === 'straightConnector1') return { kind: 'line' }
  if (/^(bent|curved)Connector\d$/.test(name)) return connector(name, preset, w, h)
  if (/^(roundRect|flowChartAlternateProcess|flowChartTerminator|round\dSameRect|round\dDiagRect|round1Rect)$/.test(name)) {
    const guide = /val (\d+)/.exec(childrenOf(child(preset, 'avLst'), 'gd')[0]?.attrs.fmla ?? '')
    const share = name === 'flowChartTerminator' ? 0.5 : guide ? Number(guide[1]) / 100_000 : 0.16667
    return { kind: 'path', d: roundRect(w, h, Math.min(w, h) * share) }
  }
  const points = POLYGONS[name]
  return points ? { kind: 'path', d: polygon(points, w, h) } : { kind: 'rect' }
}
