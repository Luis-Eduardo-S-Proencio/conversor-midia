import { describe, expect, it } from 'vitest'
import { page, run, runRight } from '../../test/page-builder'
import { assemble } from './assemble'
import { isRtlText, lineDirections, mirrorLine, readLine, readingDirections, toReadingOrder } from './bidi'
import { inPageOrder } from './glyphs'
import { inlineText } from './inlines'
import { buildLines, buildSegments, lineText, needsSpace, type Line } from './lines'
import type { Doc, Paragraph } from './model'
import type { TextRun } from './page-content'

/** O texto como aparece na página (da esquerda para a direita) lido de volta. */
const read = (shown: string, base: 0 | 1 = 1) =>
  toReadingOrder(Array.from(shown, (char) => ({ char, tag: null, width: 1 })), base)
    .map((unit) => unit.char)
    .join('')

/** Texto só de hebraico (e espaços): na página, a ordem inversa. */
const flip = (text: string) => Array.from(text).reverse().join('')

describe('da ordem da página à de leitura', () => {
  it('hebraico puro sai invertido, com o ponto no fim', () => {
    expect(read('םלוע םולש')).toBe('שלום עולם')
    expect(read('.םולש')).toBe('שלום.')
  })

  it('palavras em latim e números continuam da esquerda para a direita dentro da frase', () => {
    expect(read('שדח PDF ץבוק')).toBe('קובץ PDF חדש')
    expect(read('לומתא Windows 10 יתנקתה')).toBe('התקנתי Windows 10 אתמול')
    expect(read('םויה 12:30 העש')).toBe('שעה 12:30 היום')
    expect(read('םויה 50% לש החנה')).toBe('הנחה של 50% היום')
    expect(read('םויה 1.000,50 ריחמ')).toBe('מחיר 1.000,50 היום')
  })

  it('dois números separados por espaço trocam de lugar, como o Word os mostraria', () => {
    expect(read('20 10 ןיב')).toBe('בין 10 20')
  })

  it('parênteses: pelo desenho (Chrome, LibreOffice) ou pelo sentido (Word), cada um volta a abrir e fechar no lugar', () => {
    expect(read('(םלוע) םולש')).toBe('שלום (עולם)')
    expect(read('םויה (PDF) ץבוק')).toBe('קובץ (PDF) היום')
    expect(read(')ןאכ ומכ( םיירגוסו')).toBe('וסוגריים (כמו כאן)')
  })

  it('árabe: letras ligadas viram as comuns, a ligação lam-alef inclusive; vogais depois da letra; "%" do lado de lá', () => {
    expect(read('\uFEE1\uFEFC\uFEB4\uFEDF\uFE8D')).toBe('\u0627\u0644\u0633\u0644\u0627\u0645')
    expect(read('\u064E\u0628')).toBe('\u0628\u064E')
    expect(read('\u0661\u0662\u0663 \u0645\u0642\u0631')).toBe('\u0631\u0642\u0645 \u0661\u0662\u0663')
    // "ونسبة 50%" (e a porcentagem 50): em árabe, o "%" aparece à esquerda do número.
    expect(read('%50 \u0629\u0628\u0633\u0646\u0648')).toBe('\u0648\u0646\u0633\u0628\u0629 50%')
  })

  it('numa linha da esquerda para a direita, só a palavra em hebraico muda de ordem', () => {
    expect(read('The word םולש means peace.', 0)).toBe('The word שלום means peace.')
    expect(read('Hebrew 123 םולש English', 0)).toBe('Hebrew שלום 123 English')
    expect(read('Nada para mudar (1, 2).', 0)).toBe('Nada para mudar (1, 2).')
  })

  it('forma só com várias letras (ligação) vem na ordem de leitura e é posta na da página', () => {
    expect(inPageOrder('\u0644\u0627')).toBe('\u0627\u0644')
    expect(inPageOrder('fi')).toBe('fi')
    expect(inPageOrder('ש')).toBe('ש')
  })

  it('sentido da linha pela maioria das letras; sem letras, nenhum', () => {
    expect(isRtlText('קובץ PDF חדש')).toBe(true)
    expect(isRtlText('The word שלום')).toBe(false)
    expect(isRtlText('12:30')).toBeNull()
  })
})

const LEFT = 72
const RIGHT = 522

const lineOf = (runs: TextRun[]): Line => {
  const [line] = buildLines(buildSegments(runs))
  if (!line) throw new Error('sem linha')
  return line
}

describe('linha espelhada', () => {
  it('o começo (à direita na página) vai para a esquerda, cada pedaço com a aparência dele e as posições crescentes', () => {
    // "שלום" (comum) e depois "עולם" (negrito): na página, o negrito fica à esquerda.
    const line = lineOf([run('םלוע', 100, 100, { bold: true }), run('םולש', 125, 100)])
    const mirrored = mirrorLine(line, 600)
    const spans = mirrored.segments.flatMap((segment) => segment.spans)
    expect(spans.map((span) => [span.text, span.style.bold])).toEqual([
      ['שלום', false],
      ['עולם', true],
    ])
    expect(spans[0]?.x0).toBeCloseTo(600 - 145)
    expect(mirrored.x0).toBeCloseTo(600 - 145)
    expect(mirrored.x1).toBeCloseTo(600 - 100)
    for (const span of spans) expect(span.xs).toEqual(span.xs.toSorted((a, b) => a - b))
    const [first, second] = spans
    if (!first || !second) throw new Error('faltou pedaço')
    expect(needsSpace(first, second)).toBe(true)
    expect(lineText(mirrored)).toBe('שלום עולם')
  })

  it('trechos separados por vão grande (tabulação) trocam de ordem', () => {
    const line = lineOf([run('ןושאר', LEFT, 100), runRight('ינש', RIGHT, 100)])
    expect(lineText(mirrorLine(line, LEFT + RIGHT))).toBe('שני\tראשון')
  })

  it('linha meio a meio fica com o sentido da de cima; sem letras, também', () => {
    const lines = [lineOf([runRight(flip('מילים בעברית בשורה הראשונה'), RIGHT, 100)]), lineOf([run('PDF', 400, 112), runRight(flip('מסמך'), RIGHT, 112)]), lineOf([runRight('12:30', RIGHT, 124)])]
    expect(lineDirections(lines)).toEqual([true, true, true])
    expect(lineDirections([lineOf([run('Texto comum', LEFT, 100)]), lineOf([run('12:30', LEFT, 112)])])).toEqual([false, false])
  })

  it('linha da esquerda para a direita sem hebraico nem árabe fica igual (o mesmo objeto)', () => {
    const line = lineOf([run('Texto comum', LEFT, 100)])
    expect(readLine(line)).toBe(line)
  })
})

const build = (runs: TextRun[]): Doc => assemble([page({ runs })]).doc
const paragraphsOf = (doc: Doc): Paragraph[] => doc.sections.flatMap((section) => section.blocks).filter((block): block is Paragraph => block.kind === 'paragraph')

/** Parágrafo da direita para a esquerda encostado à direita, com as linhas quebradas em até `chars` letras. */
function rightAligned(text: string, y: number, chars = 60): TextRun[] {
  const rows: string[] = []
  for (const word of text.split(' ')) {
    const last = rows.at(-1)
    if (last !== undefined && last.length + 1 + word.length <= chars) rows[rows.length - 1] = `${last} ${word}`
    else rows.push(word)
  }
  return rows.map((row, index) => runRight(flip(row), RIGHT, y + index * 12))
}

const HEBREW = 'זה טקסט לדוגמה בעברית שנכתב מימין לשמאל וממשיך בשורה הבאה עד שהפסקה נגמרת כאן'

describe('parágrafos da direita para a esquerda', () => {
  it('linhas que quebraram por falta de espaço são um parágrafo só, na ordem de leitura, alinhado ao começo', () => {
    const [paragraph, ...rest] = paragraphsOf(build(rightAligned(HEBREW, 100)))
    expect(rest).toHaveLength(0)
    expect(paragraph && inlineText(paragraph.children)).toBe(HEBREW)
    expect(paragraph?.rtl).toBe(true)
    // No Word, num parágrafo da direita para a esquerda, "left" é o começo: o lado direito.
    expect(paragraph?.align).toBe('left')
    expect(paragraph?.left).toBe(0)
    expect(paragraph?.children.every((child) => child.kind !== 'text' || child.props.rtl)).toBe(true)
  })

  it('linha curta termina o parágrafo; o seguinte começa na linha de baixo', () => {
    const first = rightAligned(HEBREW, 100)
    const second = rightAligned('פסקה שנייה קצרה', 100 + first.length * 12)
    expect(paragraphsOf(build([...first, ...second])).map((paragraph) => inlineText(paragraph.children))).toEqual([HEBREW, 'פסקה שנייה קצרה'])
  })

  it('marcador à direita vira lista do Word', () => {
    const items = ['פריט ראשון', 'פריט שני', 'פריט שלישי'].map((text, index) => runRight(flip(`• ${text}`), RIGHT, 100 + index * 14))
    const paragraphs = paragraphsOf(build(items))
    expect(paragraphs.map((paragraph) => inlineText(paragraph.children))).toEqual(['פריט ראשון', 'פריט שני', 'פריט שלישי'])
    expect(paragraphs.every((paragraph) => paragraph.list !== undefined && paragraph.rtl)).toBe(true)
  })

  it('frase em português com uma palavra em hebraico continua da esquerda para a direita', () => {
    const [paragraph] = paragraphsOf(build([run('A palavra םולש quer dizer paz.', LEFT, 100)]))
    expect(paragraph && inlineText(paragraph.children)).toBe('A palavra שלום quer dizer paz.')
    expect(paragraph?.rtl).toBeUndefined()
  })
})

describe('sentido de cada letra, para a marca do Word', () => {
  /** "R" onde é da direita para a esquerda; `marked`: os trechos da página marcados assim. */
  const show = (text: string, base: boolean, marked = (char: string) => /[\u0590-\u06FF]/.test(char)) => {
    const chars = Array.from(text)
    return readingDirections(chars, chars.map(marked), base).map((rtl) => (rtl ? 'R' : 'L')).join('')
  }

  it('o espaço entre uma palavra de cada sentido é o da frase', () => {
    expect(show('oi שלום tu', false)).toBe('LLLRRRRLLL')
    expect(show('שלום oi עולם', true)).toBe('RRRRRLLRRRRR')
    // Entre duas do mesmo sentido, o delas.
    expect(show('a שלום עולם b', false)).toBe('LLRRRRRRRRRLL')
    expect(show('של My PC של', true)).toBe('RRRLLLLLRRR')
  })

  it('a pontuação do fim é da frase', () => {
    expect(show('של PDF.', true)).toBe('RRRLLLR')
    expect(show('PDF של.', false)).toBe('LLLLRRL')
  })

  it('número: o sinal grudado e a hora ficam inteiros; o espaço em volta segue a frase', () => {
    expect(show('של 12:30 של', true)).toBe('RRRLLLLLRRR')
    expect(show('של 50% של', true)).toBe('RRRLLLRRR')
    expect(show('של PC 10 של', true)).toBe('RRRLLLLLRRR')
    expect(show('של 10, 20', true)).toBe('RRRLLRRLL')
  })

  it('o parêntese que fecha acompanha o que abre', () => {
    expect(show('של (PDF) של', true)).toBe('RRRRLLLRRRR')
    expect(show('PC (oi)', true)).toBe('LLLLLLL')
  })
})
