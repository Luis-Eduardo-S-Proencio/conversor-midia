import { describe, expect, it } from 'vitest'
import { LOREM, hRule, lines, page, run, vRule } from '../../test/page-builder'
import { assemble } from './assemble'
import { inlineText } from './inlines'
import type { Doc, DocBlock, Inline } from './model'
import { extractNotes, noteNumbering } from './notes'
import type { PageContent, TextRun } from './page-content'

const LEFT = 72
const SMALL = { size: 6 }
const NOTE = { size: 9 }

/** Frase com um número levantado no fim. */
const cited = (text: string, y: number, mark: string): TextRun[] => [run(text, LEFT, y), run(mark, LEFT + text.length * 5, y - 4, SMALL)]
/** Nota embaixo do filete: o número levantado e o texto. */
const note = (mark: string, text: string, y: number): TextRun[] => [run(mark, LEFT, y - 3, SMALL), run(text, LEFT + mark.length * 3 + 2, y, NOTE)]
const separator = (y: number) => hRule(LEFT, LEFT + 144, y, 0.8)

const inlines = (blocks: readonly DocBlock[]): Inline[] => blocks.flatMap((block) => (block.kind === 'paragraph' ? block.children : block.rows.flatMap((row) => row.cells.flatMap((cell) => inlines(cell.content)))))
const bodyOf = (doc: Doc) => inlines(doc.sections.flatMap((section) => section.blocks))
const marksOf = (doc: Doc) => bodyOf(doc).flatMap((inline) => (inline.kind === 'note' ? [[inline.note, inline.id, inline.mark]] : []))
const noteTexts = (doc: Doc, kind: 'footnotes' | 'endnotes' = 'footnotes') => doc[kind].notes.map(({ content }) => inlineText(inlines(content)).trim())

/** Nota de duas linhas: a primeira vai até a margem. */
const LONG = ['Conforme a lei em vigor na data da assinatura do contrato, com as mudanças que vieram depois dela, e', 'o que as partes combinarem.'] as const

const footed = (): PageContent =>
  page({
    runs: [...cited('Primeira frase do texto.', 100, '1'), ...lines(LOREM, LEFT, 130, 90), ...cited('Outra frase, mais embaixo.', 220, '2'), ...note('1', 'Veja o anexo.', 760), ...note('2', LONG[0], 772), run(LONG[1], LEFT, 783, NOTE)],
    rules: [separator(748)],
  })

describe('notas de rodapé', () => {
  it('saem do texto, cada uma ligada à frase que a chama, sem o filete', () => {
    const { doc } = assemble([footed()])
    expect(marksOf(doc)).toEqual([['footnote', 1, '1'], ['footnote', 2, '2']])
    expect(noteTexts(doc)).toEqual(['Veja o anexo.', LONG.join(' ')])
    const text = inlineText(bodyOf(doc))
    expect(text).toContain('Primeira frase do texto.')
    expect(text).not.toContain('Veja o anexo')
    expect(doc.sections.flatMap((section) => section.blocks).some((block) => block.kind === 'paragraph' && block.rule)).toBe(false)
    expect(doc.footnotes.numbering).toEqual({ format: 'decimal', start: 1 })
  })

  it('o texto da nota começa pelo próprio número, e a frase continua depois do dela', () => {
    const { doc } = assemble([page({ runs: [run('Antes', LEFT, 100), run('1', 97, 96, SMALL), run('e depois.', 103, 100), ...note('1', 'A nota.', 760)], rules: [separator(748)] })])
    expect(inlines(doc.footnotes.notes[0]?.content ?? []).map((inline) => (inline.kind === 'note' ? `[${inline.self ? 'próprio' : 'chamada'}]` : inline.kind === 'text' ? inline.text : ''))).toEqual(['[próprio]', ' A nota.'])
    expect(bodyOf(doc).map((inline) => (inline.kind === 'note' ? '[1]' : inline.kind === 'text' ? inline.text : ''))).toEqual(['Antes', '[1]', ' e depois.'])
  })

  it('o expoente de "m²" não é confundido com a chamada da nota 2', () => {
    const square = [run('Área de 50 m', LEFT, 160), run('2', LEFT + 60, 156, SMALL)]
    const { doc } = assemble([page({ runs: [...cited('Primeira frase.', 100, '1'), ...square, ...cited('Segunda frase.', 200, '2'), ...note('1', 'Uma.', 760), ...note('2', 'Duas.', 772)], rules: [separator(748)] })])
    expect(marksOf(doc)).toHaveLength(2)
    expect(bodyOf(doc)).toContainEqual(expect.objectContaining({ kind: 'text', text: '2', props: expect.objectContaining({ vertical: 'super' }) }))
  })

  it('sem o número na frase, o texto de baixo do filete fica onde está', () => {
    const { doc } = assemble([page({ runs: [run('Frase sem chamada nenhuma.', LEFT, 100), ...note('1', 'Texto solto.', 760)], rules: [separator(748)] })])
    expect(doc.footnotes.notes).toEqual([])
    expect(inlineText(bodyOf(doc))).toContain('Texto solto.')
  })

  it('filete de tabela, ou com outra coluna de texto ao lado, não abre notas', () => {
    const inTable = page({ runs: [...cited('Frase do texto.', 100, '1'), ...note('1', 'Célula.', 760)], rules: [separator(748), vRule(LEFT, 748, 780)] })
    expect(extractNotes([inTable]).notes).toEqual([])
    const beside = page({ runs: [...cited('Frase do texto.', 100, '1'), ...note('1', 'Nota.', 760), run('texto da outra coluna', 320, 760, NOTE)], rules: [separator(748)] })
    expect(extractNotes([beside]).notes).toEqual([])
  })

  it('o número da página, repetido no pé, não entra na nota', () => {
    const numbered = (number: number) => page({ runs: [...cited(`Frase da página ${'xab'[number]}.`, 100, String(number)), ...lines(LOREM, LEFT, 130, 90), ...note(String(number), `Nota ${'xab'[number]}.`, 770), run(`Página ${number}`, 280, 786, NOTE)], rules: [separator(758)] })
    const { doc } = assemble([numbered(1), numbered(2)])
    expect(noteTexts(doc)).toEqual(['Nota a.', 'Nota b.'])
    expect(doc.footer).toHaveLength(1)
  })
})

describe('notas de fim', () => {
  it('a que é chamada em outra página fica no fim do documento', () => {
    const { doc } = assemble([page({ runs: [...cited('Frase da primeira página.', 100, 'i'), ...lines(LOREM, LEFT, 130, 90)] }), page({ runs: [run('Fim do texto.', LEFT, 100), ...note('i', 'Fonte: os autores.', 140)], rules: [separator(126)] })])
    expect(doc.footnotes.notes).toEqual([])
    expect(noteTexts(doc, 'endnotes')).toEqual(['Fonte: os autores.'])
    expect(marksOf(doc)).toEqual([['endnote', 1, 'i']])
    expect(doc.endnotes.numbering).toEqual({ format: 'lowerRoman', start: 1 })
  })

  it('com texto depois delas, não são notas de fim', () => {
    const pages = [page({ runs: cited('Frase da primeira página.', 100, 'i') }), page({ runs: [...note('i', 'Fonte: os autores.', 140), ...lines(LOREM, LEFT, 300, 90)], rules: [separator(126)] })]
    expect(extractNotes(pages).notes).toEqual([])
  })
})

it('numeração: contada pelo Word quando segue uma sequência; senão, a do PDF', () => {
  expect(noteNumbering(['1', '2', '3'])).toEqual({ format: 'decimal', start: 1 })
  expect(noteNumbering(['7', '8'])).toEqual({ format: 'decimal', start: 7 })
  expect(noteNumbering(['iv', 'v'])).toEqual({ format: 'lowerRoman', start: 4 })
  expect(noteNumbering(['a', 'b'])).toEqual({ format: 'lowerLetter', start: 1 })
  expect(noteNumbering(['1', '1', '2'])).toEqual({ format: null, start: 1 })
  expect(noteNumbering(['*', '**'])).toEqual({ format: null, start: 1 })
})
