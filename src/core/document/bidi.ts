/**
 * Escrita da direita para a esquerda (hebraico, árabe). O PDF guarda as letras na ordem em que aparecem na
 * página, da esquerda para a direita; o Word quer a ordem de leitura e reordena sozinho ao mostrar (algoritmo
 * bidirecional do Unicode). Aqui se faz o caminho de volta: cada letra recebe o nível que o algoritmo daria a
 * ela, e a mesma troca de ordem por níveis (regra L2), aplicada à ordem da página, devolve a de leitura.
 *
 * Uma linha da direita para a esquerda é também espelhada (x vira `eixo - x`): o começo dela, que está à
 * direita, passa para a esquerda, e o que monta parágrafos (recuos, alinhamento, onde a linha quebra,
 * marcadores) funciona sem mudar. No Word, num parágrafo da direita para a esquerda, "esquerda" quer dizer
 * "início" no alinhamento, no recuo e nas tabulações (conferido no Word 16): o espelhado já sai certo.
 */
import { needsSpace, type Line, type Segment, type Span } from './lines'

/** Escritas da direita para a esquerda (pelas extensões: os sinais de vogal do árabe são "herdados"). */
const RTL_SCRIPT = /[\p{Script_Extensions=Hebrew}\p{Script_Extensions=Arabic}\p{Script_Extensions=Syriac}\p{Script_Extensions=Thaana}\p{Script_Extensions=Nko}\p{Script_Extensions=Samaritan}\p{Script_Extensions=Mandaic}\p{Script_Extensions=Adlam}]/u
/** Faixas em que essas escritas moram: sem nada nelas, a conta letra por letra nem começa (a maioria das linhas). */
const MAYBE_RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE]|[\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u
const LETTER_OR_MARK = /[\p{L}\p{M}]/u
const DIGIT = /\p{Nd}/u
/** Grudam num número ("50%", "R$ 10"): fazem parte dele. */
const NUMBER_SIGN = /[#%\u2030\u2031\u00B0\u2032-\u2034\p{Sc}\u066A]/u
/** Um só entre dois números continua o número ("12:30", "1.000,50", "3/4", "1-2"). */
const NUMBER_JOINER = /^[.,:/\u060C\u066B\u066C+-]$/u
/** Algarismos arábico-índicos e letras do árabe: o número perto delas não leva o "%" junto. */
const ARABIC_DIGIT = /[\u0660-\u0669\u06F0-\u06F9]/u
const ARABIC_LETTER = /\p{Script_Extensions=Arabic}/u
/** Sinais que trocam de desenho na escrita da direita para a esquerda. */
const MIRROR: Readonly<Record<string, string>> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '\u00AB': '\u00BB', '\u00BB': '\u00AB', '\u2039': '\u203A', '\u203A': '\u2039', '\u2264': '\u2265', '\u2265': '\u2264' }
const OPENING = new Set(['(', '[', '{', '<', '\u00AB', '\u2039'])
const CLOSING = new Set([')', ']', '}', '>', '\u00BB', '\u203A'])
/** Formas de apresentação do árabe (letras já ligadas): viram as letras comuns, como o Word as escreve. */
const PRESENTATION = /[\uFB50-\uFDFF\uFE70-\uFEFE]/u

type Kind = 'L' | 'R' | 'N' | 'O'

function kindOf(char: string): Kind {
  if (DIGIT.test(char)) return 'N'
  if (!LETTER_OR_MARK.test(char)) return 'O'
  return RTL_SCRIPT.test(char) ? 'R' : 'L'
}

/** Tem letra (ou sinal de letra) da direita para a esquerda? */
export const hasRtl = (text: string) => MAYBE_RTL.test(text) && Array.from(text).some((char) => kindOf(char) === 'R')

/** Parte das letras que é da direita para a esquerda; `null` sem letras (números, sinais). */
function rtlShare(text: string): number | null {
  if (!MAYBE_RTL.test(text)) return /\p{L}/u.test(text) ? 0 : null
  let rtl = 0
  let ltr = 0
  for (const char of text) {
    const kind = kindOf(char)
    if (kind === 'R') rtl += 1
    else if (kind === 'L') ltr += 1
  }
  return rtl + ltr === 0 ? null : rtl / (rtl + ltr)
}

/** A maior parte das letras é da direita para a esquerda? `null` sem letras. */
export function isRtlText(text: string): boolean | null {
  const share = rtlShare(text)
  return share === null ? null : share > 0.5
}

/**
 * Número depois de palavra em árabe (à direita dele na página) ou em algarismos arábico-índicos: para o
 * algoritmo, é "número árabe", e o "%" não gruda nele (em árabe, o "50%" aparece com o "%" à esquerda).
 */
function isArabicNumber(chars: readonly string[], kinds: readonly Kind[], index: number): boolean {
  if (ARABIC_DIGIT.test(chars[index] ?? '')) return true
  let at = index
  while (kinds[at] === 'N' || kinds[at] === 'O') at += 1
  return kinds[at] === 'R' && ARABIC_LETTER.test(chars[at] ?? '')
}

/** Sinais grudados num número passam a ser parte dele. */
function joinNumbers(kinds: Kind[], chars: readonly string[]): void {
  for (let pass = 0; pass < 2; pass += 1) {
    kinds.forEach((kind, index) => {
      if (kind !== 'O' || !NUMBER_SIGN.test(chars[index] ?? '')) return
      const number = kinds[index - 1] === 'N' ? index - 1 : kinds[index + 1] === 'N' ? index + 1 : -1
      if (number >= 0 && !isArabicNumber(chars, kinds, number)) kinds[index] = 'N'
    })
  }
}

/**
 * Nível de cada letra, na ordem da página: pares da esquerda para a direita, ímpares da direita para a
 * esquerda; `base` é o sentido da linha. Os neutros (espaços, pontuação) ficam com o sentido dos vizinhos
 * quando os dois concordam, senão com o da linha. Para os vizinhos, número no nível 2 conta como da direita
 * para a esquerda; numa linha da direita para a esquerda, latim perto de número forma um trecho só
 * ("Windows 10"). Duas leituras diferentes podem aparecer iguais na página: vale uma que o Word mostre igual.
 */
export function levelsOf(chars: readonly string[], base: 0 | 1): number[] {
  const kinds = chars.map(kindOf)
  joinNumbers(kinds, chars)
  const levels = kinds.map((kind, index): number => {
    if (kind === 'R') return 1
    if (kind === 'L') return base === 1 ? 2 : 0
    if (kind === 'N') return base === 1 || rtlAfter(kinds, index) ? 2 : 0
    return -1
  })
  for (let index = 0; index < kinds.length; index += 1) {
    if (kinds[index] !== 'O') continue
    let after = index
    while (after < kinds.length && kinds[after] === 'O') after += 1
    const level = neutralLevel(kinds[index - 1], kinds[after], levels[index - 1] ?? base, levels[after] ?? base, chars.slice(index, after), base)
    for (let at = index; at < after; at += 1) levels[at] = level
    index = after - 1
  }
  return levels
}

/** Numa linha da esquerda para a direita, o número só se junta ao trecho invertido quando ele vem logo à direita. */
function rtlAfter(kinds: readonly Kind[], index: number): boolean {
  let at = index
  while (kinds[at] === 'N' || kinds[at] === 'O') at += 1
  return kinds[at] === 'R'
}

function neutralLevel(left: Kind | undefined, right: Kind | undefined, leftLevel: number, rightLevel: number, between: readonly string[], base: 0 | 1): number {
  if (left === undefined || right === undefined) return base
  if (left === 'N' && right === 'N' && between.length === 1 && NUMBER_JOINER.test(between[0] ?? '')) return leftLevel
  if (base === 1) return (left === 'L' || right === 'L') && left !== 'R' && right !== 'R' ? 2 : 1
  const rightToLeft = (kind: Kind, level: number) => kind === 'R' || (kind === 'N' && level === 2)
  return rightToLeft(left, leftLevel) && rightToLeft(right, rightLevel) ? 1 : 0
}

/** Troca de ordem por níveis (regra L2): do maior nível ao 1, cada trecho seguido com nível igual ou maior é invertido. */
export function reorder<T>(items: readonly T[], levels: readonly number[]): T[] {
  const order = items.map((item, index) => ({ item, level: levels[index] ?? 0 }))
  const highest = Math.max(0, ...order.map((entry) => entry.level))
  for (let level = highest; level >= 1; level -= 1) {
    let start = -1
    for (let index = 0; index <= order.length; index += 1) {
      const inside = index < order.length && (order[index]?.level ?? 0) >= level
      if (inside && start < 0) start = index
      if (!inside && start >= 0) {
        order.splice(start, index - start, ...order.slice(start, index).reverse())
        start = -1
      }
    }
  }
  return order.map((entry) => entry.item)
}

/** Uma letra (ou um espaço) e a largura que ela ocupa, com o pedaço de onde veio. */
export interface Unit<T> {
  char: string
  tag: T
  width: number
}

/**
 * Parênteses e afins: uns programas (Chrome, LibreOffice) gravam o desenho, e o "(" que aparece à esquerda de
 * um trecho da direita para a esquerda é, na leitura, o ")" que o fecha; o Word grava o sentido, e lá o ")"
 * aparece primeiro na ordem da página. O primeiro deles nos trechos da direita para a esquerda diz qual é.
 */
function drawnShapes(chars: readonly string[], levels: readonly number[]): boolean {
  const index = chars.findIndex((char, at) => (levels[at] ?? 0) % 2 === 1 && (OPENING.has(char) || CLOSING.has(char)))
  return index >= 0 && OPENING.has(chars[index] ?? '')
}

/** Da ordem da página à de leitura: sinais desenhados ao contrário desfeitos e letras ligadas do árabe separadas. */
export function toReadingOrder<T>(units: ReadonlyArray<Unit<T>>, base: 0 | 1): Array<Unit<T>> {
  const chars = units.map((unit) => unit.char)
  const levels = levelsOf(chars, base)
  const mirror = drawnShapes(chars, levels)
  const marked = units.map((unit, index) => ({ unit, odd: (levels[index] ?? 0) % 2 === 1 }))
  return reorder(marked, levels).flatMap(({ unit, odd }) => {
    const char = mirror && odd ? (MIRROR[unit.char] ?? unit.char) : unit.char
    if (!PRESENTATION.test(char)) return [{ ...unit, char }]
    const plain = char.normalize('NFKC')
    // A largura da forma ligada é dividida pelas letras que saem dela.
    return Array.from(plain, (letter) => ({ ...unit, char: letter, width: unit.width / Array.from(plain).length }))
  })
}

/**
 * Sentido de cada letra do parágrafo na ordem de leitura (verdadeiro: da direita para a esquerda), para a marca
 * que o Word pede em cada trecho. As letras têm o delas. Espaços e pontuação ficam com o dos dois vizinhos quando
 * eles concordam, senão com o do parágrafo (`base`): o espaço entre "שלום" e "means" é da frase, e não da palavra.
 * `marked`: o sentido do trecho de onde cada letra veio; vale para os números e os sinais grudados neles ("50%").
 */
export function readingDirections(chars: readonly string[], marked: readonly boolean[], base: boolean): boolean[] {
  const kinds = chars.map(kindOf)
  const inNumber = (index: number) => {
    const [before, after] = [kinds[index - 1] === 'N', kinds[index + 1] === 'N']
    const char = chars[index] ?? ''
    return kinds[index] === 'N' || ((before || after) && NUMBER_SIGN.test(char)) || (before && after && NUMBER_JOINER.test(char))
  }
  let strong = base
  /** O que cada letra é para os neutros em volta: na frase em hebraico, o número acompanha a palavra de antes. */
  const context = kinds.map((kind, index): boolean | null => {
    if (kind === 'R' || kind === 'L') strong = kind === 'R'
    else if (!inNumber(index)) return null
    else if (!base) return marked[index] ?? base
    return strong
  })
  const following: boolean[] = []
  let near = base
  for (let index = chars.length - 1; index >= 0; index -= 1) {
    near = context[index] ?? near
    following[index] = near
  }
  const result: boolean[] = []
  const open: number[] = []
  near = base
  chars.forEach((char, index) => {
    const own = context[index] ?? (near === following[index] ? near : base)
    result.push(inNumber(index) ? (marked[index] ?? base) : own)
    near = context[index] ?? near
    if (OPENING.has(char)) open.push(index)
    // O que fecha acompanha o que abriu: "(PDF)" não pode sair com um parêntese para cada lado.
    const start = CLOSING.has(char) ? open.pop() : undefined
    if (start !== undefined) result[index] = result[start] ?? base
  })
  return result
}

/** Letras do trecho na ordem da página, com a largura de cada uma e os espaços entre os pedaços. */
function pageUnits(segment: Segment): Array<Unit<Span>> {
  const units: Array<Unit<Span>> = []
  let previous: Span | undefined
  for (const span of segment.spans) {
    if (previous && needsSpace(previous, span)) units.push({ char: ' ', tag: previous, width: span.x0 - previous.x1 })
    const chars = Array.from(span.text)
    let offset = 0
    chars.forEach((char, index) => {
      const start = span.xs[offset] ?? span.x0
      offset += char.length
      const end = index === chars.length - 1 ? span.x1 : (span.xs[offset] ?? span.x1)
      units.push({ char, tag: span, width: Math.max(0, end - start) })
    })
    previous = span
  }
  return units
}

interface Piece {
  source: Span
  chars: Array<{ char: string; x: number; width: number }>
}

/**
 * Pedaços na ordem de leitura, postos um depois do outro a partir de `start`: cada um com as letras seguidas
 * que vieram do mesmo pedaço da página (aparência, link e o resto vêm dele). O espaço fica com a palavra de
 * antes e sai das pontas: o vão entre os pedaços diz onde há espaço, como no resto da leitura.
 */
function packSpans(units: ReadonlyArray<Unit<Span>>, start: number): Span[] {
  const pieces: Piece[] = []
  let x = start
  for (const unit of units) {
    const last = pieces.at(-1)
    const piece = last && (last.source === unit.tag || unit.char === ' ') ? last : { source: unit.tag, chars: [] }
    if (piece !== last) pieces.push(piece)
    piece.chars.push({ char: unit.char, x, width: unit.width })
    x += unit.width
  }
  return pieces.flatMap(toSpan)
}

function toSpan({ source, chars }: Piece): Span[] {
  let first = 0
  let last = chars.length - 1
  while (first <= last && chars[first]?.char === ' ') first += 1
  while (last >= first && chars[last]?.char === ' ') last -= 1
  const kept = chars.slice(first, last + 1)
  const [head] = kept
  const tail = kept.at(-1)
  if (!head || !tail) return []
  const xs = kept.flatMap(({ char, x, width }) => Array.from({ length: char.length }, (_, index) => x + (width * index) / char.length))
  return [{ ...source, text: kept.map(({ char }) => char).join(''), xs, x0: head.x, x1: tail.x + tail.width }]
}

/** Linha da esquerda para a direita com palavras da direita para a esquerda: só elas mudam de ordem, no lugar. */
export function readLine(line: Line): Line {
  if (!line.segments.some((segment) => segment.spans.some((span) => hasRtl(span.text)))) return line
  const segments = line.segments.map((segment) => ({ ...segment, spans: packSpans(toReadingOrder(pageUnits(segment), 0), segment.x0) }))
  return { ...line, segments }
}

/** Linha da direita para a esquerda, na ordem de leitura e espelhada em volta de `axis`: o começo fica à esquerda. */
export function mirrorLine(line: Line, axis: number): Line {
  const segments = line.segments.toReversed().map((segment): Segment => {
    const x0 = axis - segment.x1
    return { ...segment, spans: packSpans(toReadingOrder(pageUnits(segment), 1), x0), x0, x1: axis - segment.x0 }
  })
  return { ...line, segments, x0: axis - line.x1, x1: axis - line.x0 }
}

/**
 * Sentido de cada linha (verdadeiro: da direita para a esquerda): o da maioria das letras. Linha sem letras,
 * ou meio a meio (a última de um parágrafo em árabe: "مثل PDF."), fica com o da vizinha de cima (ou de baixo).
 */
export function lineDirections(lines: readonly Line[]): boolean[] {
  const shares = lines.map((line) => rtlShare(line.segments.flatMap((segment) => segment.spans.map((span) => span.text)).join(' ')))
  const own = shares.map((share) => (share === null || (share > 0.35 && share < 0.65) ? null : share >= 0.65))
  const near = (index: number) => own.slice(0, index).findLast((other) => other !== null) ?? own.slice(index + 1).find((other) => other !== null)
  return own.map((value, index) => value ?? near(index) ?? (shares[index] ?? 0) > 0.5)
}
