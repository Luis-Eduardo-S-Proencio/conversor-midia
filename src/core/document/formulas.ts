/**
 * Fórmulas em destaque (numa linha só delas, com frações, índices, raízes): o PDF só guarda letras soltas em
 * lugares diferentes, e montar a fórmula do Word a partir delas é adivinhar. A área inteira entra como
 * figura, fiel ao PDF (mas não editável). A fórmula no meio da frase continua texto, com os índices.
 * Aqui só se decide quais áreas; quem desenha é o Worker, como nas figuras.
 */
import { areaOf, centerInside, heightOf, overlap, unionOf, widthOf, type Rect } from './geometry'
import { findGrids } from './grid'
import { buildSegments, type Segment } from './lines'
import type { PageContent } from './page-content'

/** Parte mínima de letras e símbolos em fonte de fórmula, contra as letras em fonte de texto. */
const MIN_SHARE = 0.6
const MIN_MATH = 2
/** Palavras de 4 letras ou mais em fonte de fórmula: é a fonte do texto (há quem escreva tudo em Cambria Math). */
const MAX_WORDS = 2
const WORD = /\p{L}{4,}/gu
/** Nomes de função que o LaTeX escreve na fonte do texto, dentro da fórmula (sen e tg: como se escreve no Brasil). */
const OPERATORS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'sen', 'tg', 'cotg', 'cossec', 'arcsin', 'arccos', 'arctan', 'arcsen', 'arctg', 'sinh', 'cosh', 'tanh', 'senh', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'det', 'dim', 'ker', 'deg', 'arg', 'gcd', 'mod', 'Pr'])
/** Número da equação, ao lado dela na mesma linha: "(1)", "(2.3)", "[A.1]". */
const EQUATION_NUMBER = /^[([]\s*[\p{L}\p{N}][\p{L}\p{N}.,'*-]{0,7}\s*[)\]]$/u
/** Linha de texto da coluna, em cima ou embaixo da fórmula: bem mais larga que uma célula de tabela. */
const MIN_COLUMN_SHARE = 0.25

interface Piece extends Rect {
  size: number
}

interface Counted {
  segment: Segment
  math: number
  prose: number
  words: number
}

function count(segment: Segment): Counted {
  let math = 0
  let prose = 0
  let words = 0
  for (const span of segment.spans) {
    if (span.math) {
      math += span.text.replace(/\s/g, '').length
      words += span.text.match(WORD)?.length ?? 0
    } else {
      for (const word of span.text.match(/\p{L}+/gu) ?? []) if (!OPERATORS.has(word)) prose += word.length
    }
  }
  return { segment, math, prose, words }
}

const isFormula = ({ math, prose, words }: Counted) => math >= MIN_MATH && math / (math + prose) >= MIN_SHARE && words <= MAX_WORDS

/** Sem letras de texto: pedaço de fórmula ("x =" antes da fração, o "2" embaixo dela) se estiver encostado numa. */
const hasNoProse = ({ prose }: Counted) => prose === 0

const pieceOf = (segment: Segment): Piece => ({ x0: segment.x0, y0: segment.y0, x1: segment.x1, y1: segment.y1, size: segment.size })

/** Partes da mesma fórmula: uma em cima da outra (fração, índice) ou lado a lado na mesma altura, perto. */
function near(a: Piece, b: Rect & { size?: number }): boolean {
  const size = Math.max(a.size, b.size ?? 0)
  const across = overlap(a.x0, a.x1, b.x0, b.x1)
  const down = overlap(a.y0, a.y1, b.y0, b.y1)
  const verticalGap = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1)
  const horizontalGap = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1)
  return (across > 0 && verticalGap < size * 0.5) || (down > 0 && horizontalGap < size * 2)
}

function merge(pieces: Piece[]): Piece[] {
  const groups = pieces.map((piece) => ({ ...piece }))
  for (let changed = true; changed; ) {
    changed = false
    for (let index = 0; index < groups.length && !changed; index += 1) {
      for (let other = index + 1; other < groups.length; other += 1) {
        const a = groups[index]
        const b = groups[other]
        if (!a || !b || !near(a, b)) continue
        groups[index] = { ...(unionOf([a, b]) ?? a), size: Math.max(a.size, b.size) }
        groups.splice(other, 1)
        changed = true
        break
      }
    }
  }
  return groups
}

const textOf = (segment: Segment) => segment.spans.map((span) => span.text).join('').trim()
const middleX = (rect: Rect) => (rect.x0 + rect.x1) / 2
const middleY = (rect: Rect) => (rect.y0 + rect.y1) / 2
const reaches = (rect: Rect, x: number) => rect.x0 <= x && x <= rect.x1

/**
 * A fórmula em destaque fica sozinha na linha da coluna dela (o número da equação pode estar ao lado). Outra coisa
 * na mesma altura é célula de tabela sem linhas ou texto da própria linha, e aí a fórmula continua texto; a não ser
 * que esteja noutra coluna: a linha de texto logo acima ou logo abaixo da fórmula passa por ela e não chega até lá.
 */
function standsAlone(group: Rect, counted: readonly Counted[], pageWidth: number): boolean {
  const others = counted
    .map((item) => item.segment)
    .filter((segment) => !centerInside(segment, group) && overlap(segment.y0, segment.y1, group.y0, group.y1) > heightOf(segment) * 0.5 && !EQUATION_NUMBER.test(textOf(segment)))
  if (others.length === 0) return true
  const column = counted
    .filter((item) => item.prose > 0 && widthOf(item.segment) >= pageWidth * MIN_COLUMN_SHARE && reaches(item.segment, middleX(group)))
    .map((item) => item.segment)
  const above = column.filter((segment) => middleY(segment) < group.y0).toSorted((a, b) => b.y1 - a.y1)[0]
  const below = column.filter((segment) => middleY(segment) > group.y1).toSorted((a, b) => a.y0 - b.y0)[0]
  const neighbours = [above, below].filter((segment) => segment !== undefined)
  return others.every((other) => neighbours.some((line) => !reaches(line, middleX(other))))
}

/** Áreas da página que são fórmulas em destaque. */
export function findFormulas(page: PageContent): Rect[] {
  if (!page.runs.some((run) => run.math)) return []
  const counted = buildSegments(page.runs).map(count)
  // Dentro de uma tabela com linhas, a fórmula fica na célula, como texto.
  const tables = findGrids(page.rules).grids.filter((grid) => grid.cells.length > 1)
  const formulas = counted.filter((item) => isFormula(item) && !tables.some((grid) => centerInside(item.segment, grid)))
  if (formulas.length === 0) return []
  const loose = counted.filter((item) => hasNoProse(item) && !isFormula(item)).map((item) => pieceOf(item.segment))
  const prose = counted.filter((item) => item.prose > 0 && !isFormula(item)).map((item) => item.segment)
  let groups = merge(formulas.map((item) => pieceOf(item.segment)))
  const size = groups[0]?.size ?? 10
  // Traços (de frações, de raízes) embaixo ou em cima de uma parte da fórmula.
  const strokes = [...page.rules, ...page.drawings].map((part): Piece => ({ x0: part.x0, y0: part.y0, x1: part.x1, y1: part.y1, size }))
  // Pedaços sem texto e traços encostados na fórmula fazem parte dela (o que encosta no que entrou também).
  for (let round = 0; round < 4; round += 1) {
    const extra = [
      ...loose.filter((piece) => groups.some((group) => near(group, piece))),
      ...strokes.filter((stroke) => groups.some((group) => near(group, stroke) && overlap(group.x0, group.x1, stroke.x0, stroke.x1) >= (stroke.x1 - stroke.x0) * 0.5)),
    ]
    const grown = merge([...groups, ...extra])
    const same = grown.length === groups.length && grown.every((group, index) => areaOf(group) === areaOf(groups[index] ?? group))
    groups = grown
    if (same) break
  }
  // Texto corrido dentro da área ficaria preso na figura: a fórmula continua texto.
  return groups
    .filter((group) => !prose.some((segment) => overlap(segment.x0, segment.x1, group.x0, group.x1) > 0 && overlap(segment.y0, segment.y1, group.y0, group.y1) > heightOf(segment) * 0.5))
    .filter((group) => standsAlone(group, counted, page.width))
    .map((group) => ({ x0: Math.max(0, group.x0 - 2), y0: Math.max(0, group.y0 - 2), x1: Math.min(page.width, group.x1 + 2), y1: Math.min(page.height, group.y1 + 2) }))
}
