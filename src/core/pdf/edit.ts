/**
 * Editar PDF: o projeto (as páginas na ordem do resultado, cada uma com o que se pôs nela, o formulário e as
 * marcas repetidas) e o que vai para o Worker, que abre o arquivo uma vez e grava uma vez.
 */
import type { PdfElement } from './elements'
import { resolveStamps, stampsProblem, type Size, type StampChoices, type StampContext, type Stamps } from './stamps'
import type { TextFontId } from '../video/text'

type WithoutPage<T> = T extends unknown ? Omit<T, 'page'> : never

/** O que foi digitado numa assinatura, para trocar a letra depois, e as medidas da imagem dela. */
export interface TypedSignature extends Size {
  text: string
  color: string
  font: TextFontId
}

/** Um item sobre a página, nas medidas da página como aparece no resultado (com o giro dela). */
export type PageElement = WithoutPage<PdfElement> & {
  /** Assinatura (desenhada, digitada ou imagem): fica no grupo Assinar. */
  signature?: true
  /** Só na assinatura digitada (a imagem é feita a partir disto). */
  typed?: TypedSignature
}

export interface EditPage {
  id: string
  /** Página do arquivo, a partir de 0; -1 é uma página em branco. */
  source: number
  /** Giro a mais, em graus, no sentido horário: 0, 90, 180 ou 270. */
  rotation: number
  /** Medidas da página em branco. */
  blank?: Size
  elements: PageElement[]
}

export interface FormEdit {
  values: Readonly<Record<string, string>>
  /** Os campos viram texto fixo. */
  flatten: boolean
}

export interface PdfProject {
  pages: EditPage[]
  form: FormEdit
  stamps: StampChoices
}

/** Uma página do resultado, para o Worker. */
export interface PageRef {
  file: number
  page: number
  rotation?: number
  /** Medidas de uma página em branco (`page` = -1). */
  size?: [number, number]
}

/** Tudo o que o Worker faz numa exportação. */
export interface EditInput {
  file: Blob
  /** As páginas do resultado; `null`: as do arquivo, como estão. */
  pages: PageRef[] | null
  /** Cada item com `page` = a página do resultado, a partir de 0. */
  elements: PdfElement[]
  /** Só quando algo mudou no formulário. */
  form: FormEdit | null
  stamps: Stamps
}

let lastId = 0
export const newEditId = (prefix: string) => `${prefix}-${++lastId}`

export const startPages = (count: number): EditPage[] => Array.from({ length: count }, (_, source) => ({ id: newEditId('pagina'), source, rotation: 0, elements: [] }))

/* Medidas */

const A4: Size = { width: 595.28, height: 841.89 }

/** Medidas da página como aparece no resultado. `sources`: as do arquivo, como aparecem (giro dele incluído). */
export function pageSize(page: EditPage, sources: readonly Size[]): Size {
  const base = page.source < 0 ? (page.blank ?? A4) : (sources[page.source] ?? A4)
  return page.rotation % 180 === 0 ? { width: base.width, height: base.height } : { width: base.height, height: base.width }
}

/* Itens que acompanham o giro da página */

type Point = readonly [number, number]

/** Leva um ponto da página de medidas `size` para a mesma página girada 90° (horário ou anti-horário). */
const turnPoint = ([x, y]: Point, size: Size, clockwise: boolean): Point => (clockwise ? [size.height - y, x] : [y, size.width - x])

/** A caixa de uma linha ou seta: com `flip` e `up`, ela guarda as duas pontas (e de qual sai a seta). */
export interface LineBox {
  x: number
  y: number
  width: number
  height: number
  flip: boolean
  up: boolean
}

/** Linha ou seta pelas duas pontas, com a seta na segunda. */
export function lineBetween(from: Point, to: Point): LineBox {
  return { x: Math.min(from[0], to[0]), y: Math.min(from[1], to[1]), width: Math.abs(to[0] - from[0]), height: Math.abs(to[1] - from[1]), flip: to[0] < from[0], up: to[1] < from[1] !== to[0] < from[0] }
}

/** As duas pontas da linha ou seta (a seta fica na segunda). */
export function lineEnds(element: LineBox): [Point, Point] {
  const left: Point = [element.x, element.up ? element.y + element.height : element.y]
  const right: Point = [element.x + element.width, element.up ? element.y : element.y + element.height]
  return element.flip ? [right, left] : [left, right]
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * Leva uma ponta (0, a de onde sai; 1, a da seta) a outro ponto, sem sair da página; a outra fica onde está. Passar
 * por cima da outra ponta só muda a direção: a caixa não tem tamanho mínimo que a prenda.
 */
export function moveLineEnd<E extends LineBox>(element: E, end: 0 | 1, to: Point, page: Size): E {
  const [from, tip] = lineEnds(element)
  const point: Point = [clamp(to[0], 0, page.width), clamp(to[1], 0, page.height)]
  return { ...element, ...(end === 0 ? lineBetween(point, tip) : lineBetween(from, point)) }
}

/** Move o item; o meio dele nunca sai da página (senão não daria mais para pegar). */
export function moveElement<E extends { x: number; y: number; width: number; height: number }>(element: E, dx: number, dy: number, page: Size): E {
  const middle = { x: clamp(element.x + element.width / 2 + dx, 0, page.width), y: clamp(element.y + element.height / 2 + dy, 0, page.height) }
  return { ...element, x: middle.x - element.width / 2, y: middle.y - element.height / 2 }
}

/** Para onde a linha ou a seta vai, da primeira ponta à segunda: sobe para a direita (`ne`), desce para a direita... */
export type LineDirection = 'ne' | 'se' | 'sw' | 'nw'

const DIRECTIONS: Record<LineDirection, { flip: boolean; up: boolean }> = {
  ne: { flip: false, up: true },
  se: { flip: false, up: false },
  sw: { flip: true, up: true },
  nw: { flip: true, up: false },
}

export const lineDirection = ({ flip, up }: { flip: boolean; up: boolean }): LineDirection => (flip ? (up ? 'sw' : 'nw') : up ? 'ne' : 'se')

/** A mesma caixa, apontando para outro lado. */
export const pointLine = (direction: LineDirection): { flip: boolean; up: boolean } => DIRECTIONS[direction]

/**
 * O item numa página girada 90°: formas, destaques e traços giram com ela; texto, imagem, assinatura e comentário
 * só mudam de lugar e continuam em pé, para continuar legíveis.
 */
export function turnElement(element: PageElement, size: Size, clockwise: boolean): PageElement {
  const corner = turnPoint([element.x, element.y], size, clockwise)
  const opposite = turnPoint([element.x + element.width, element.y + element.height], size, clockwise)
  const box = { x: Math.min(corner[0], opposite[0]), y: Math.min(corner[1], opposite[1]), width: element.height, height: element.width }
  switch (element.kind) {
    case 'rect':
    case 'ellipse':
    case 'highlight':
    case 'cover':
      return { ...element, ...box }
    case 'line':
    case 'arrow': {
      const [from, to] = lineEnds(element)
      return { ...element, ...lineBetween(turnPoint(from, size, clockwise), turnPoint(to, size, clockwise)) }
    }
    case 'ink':
      return { ...element, ...box, points: element.points.map((stroke) => stroke.map(([x, y]) => (clockwise ? ([1 - y, x] as const) : ([y, 1 - x] as const)))) }
    default: {
      const [cx, cy] = turnPoint([element.x + element.width / 2, element.y + element.height / 2], size, clockwise)
      return { ...element, x: cx - element.width / 2, y: cy - element.height / 2 }
    }
  }
}

/** Gira a página (múltiplos de 90°, positivo no sentido horário) com o que está nela. */
export function turnPage(page: EditPage, degrees: number, sources: readonly Size[]): EditPage {
  const steps = Math.round(degrees / 90)
  let turned = page
  for (let step = 0; step < Math.abs(steps); step += 1) {
    const size = pageSize(turned, sources)
    turned = { ...turned, rotation: (turned.rotation + (steps > 0 ? 90 : 270)) % 360, elements: turned.elements.map((element) => turnElement(element, size, steps > 0)) }
  }
  return turned
}

/* Operações sobre as páginas */

export function movePage(pages: readonly EditPage[], id: string, to: number): EditPage[] {
  const from = pages.findIndex((page) => page.id === id)
  const page = pages[from]
  if (!page || to < 0 || to >= pages.length || to === from) return [...pages]
  return pages.toSpliced(from, 1).toSpliced(to, 0, page)
}

/** A cópia vem logo depois, com cópias do que estava na página. */
export const duplicatePage = (pages: readonly EditPage[], id: string): EditPage[] =>
  pages.flatMap((page) => (page.id === id ? [page, { ...page, id: newEditId('pagina'), elements: page.elements.map((element) => ({ ...element, id: newEditId('elemento') })) }] : [page]))

/** Tira a página e o que estava nela. A última não sai. */
export const removePage = (pages: readonly EditPage[], id: string): EditPage[] => (pages.length > 1 ? pages.filter((page) => page.id !== id) : [...pages])

/** Página em branco depois de `after`, do tamanho dela como aparece. */
export function insertBlank(pages: readonly EditPage[], after: string, sources: readonly Size[]): EditPage[] {
  const at = pages.findIndex((page) => page.id === after)
  const reference = pages[at]
  const blank: EditPage = { id: newEditId('pagina'), source: -1, rotation: 0, blank: reference ? pageSize(reference, sources) : A4, elements: [] }
  return pages.toSpliced(at + 1, 0, blank)
}

/* Itens */

export interface Located {
  page: EditPage
  element: PageElement
}

export function findElement(pages: readonly EditPage[], id: string | null): Located | null {
  for (const page of pages) {
    const element = page.elements.find((item) => item.id === id)
    if (element) return { page, element }
  }
  return null
}

export const addElement = (pages: readonly EditPage[], pageId: string, element: PageElement): EditPage[] => pages.map((page) => (page.id === pageId ? { ...page, elements: [...page.elements, element] } : page))

export const updateElement = (pages: readonly EditPage[], id: string, change: (element: PageElement) => PageElement): EditPage[] =>
  pages.map((page) => (page.elements.some((element) => element.id === id) ? { ...page, elements: page.elements.map((element) => (element.id === id ? change(element) : element)) } : page))

export const removeElement = (pages: readonly EditPage[], id: string): EditPage[] => pages.map((page) => (page.elements.some((element) => element.id === id) ? { ...page, elements: page.elements.filter((element) => element.id !== id) } : page))

/* O que muda no arquivo */

/** As páginas continuam as do arquivo, na mesma ordem e sem giro. */
export const samePages = (pages: readonly EditPage[], count: number): boolean => pages.length === count && pages.every((page, index) => page.source === index && page.rotation === 0)

export const formChanged = (form: FormEdit, initial: Readonly<Record<string, string>>): boolean => form.flatten || Object.entries(form.values).some(([name, value]) => (initial[name] ?? '') !== value)

export const hasElements = (pages: readonly EditPage[]): boolean => pages.some((page) => page.elements.length > 0)

const anyStamp = ({ numbers, header, watermark }: StampChoices) => numbers.on || header.on || watermark.on

/** Há alguma coisa para exportar. */
export const projectChanged = (project: PdfProject, count: number, initialForm: Readonly<Record<string, string>>): boolean =>
  !samePages(project.pages, count) || hasElements(project.pages) || formChanged(project.form, initialForm) || anyStamp(project.stamps)

/** O que impede de exportar (as marcas mal preenchidas); `null` quando está tudo certo. */
export const projectProblem = (project: PdfProject): string | null => stampsProblem(project.stamps, project.pages.length)

export function editInput(file: Blob, project: PdfProject, count: number, initialForm: Readonly<Record<string, string>>, context: StampContext): EditInput {
  const { pages } = project
  return {
    file,
    pages: samePages(pages, count) ? null : pages.map((page) => ({ file: 0, page: page.source, ...(page.rotation !== 0 && { rotation: page.rotation }), ...(page.source < 0 && page.blank && { size: [page.blank.width, page.blank.height] as [number, number] }) })),
    elements: pages.flatMap((page, index) => page.elements.map((element) => ({ ...element, page: index }) as PdfElement)),
    form: formChanged(project.form, initialForm) ? project.form : null,
    stamps: resolveStamps(project.stamps, pages.length, context),
  }
}
