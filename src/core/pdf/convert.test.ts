import { describe, expect, it } from 'vitest'
import { documentErrorMessage } from '../document/messages'
import { convertProblem, maxFilesFor, parseSource, parseTarget, sourceOf } from './convert'

describe('Converter PDF: o que foi aberto', () => {
  it('um tipo só, várias imagens contam como um, e tipos diferentes juntos não', () => {
    expect(sourceOf([])).toBeNull()
    expect(sourceOf(['pdf'])).toBe('pdf')
    expect(sourceOf(['docx'])).toBe('docx')
    expect(sourceOf(['xlsx'])).toBe('xlsx')
    expect(sourceOf(['pptx'])).toBe('pptx')
    // Os de 97 a 2003 seguem o caminho dos atuais.
    expect((['doc', 'xls', 'ppt'] as const).map((kind) => sourceOf([kind]))).toEqual(['docx', 'xlsx', 'pptx'])
    expect(sourceOf(['jpeg', 'png', 'heic'])).toBe('images')
    expect(sourceOf(['pdf', 'jpeg'])).toBe('mixed')
    expect(sourceOf(['docx', 'xlsx'])).toBe('mixed')
    // Arquivo que nenhuma conversão abre.
    expect(sourceOf(['zip'])).toBe('mixed')
  })

  it('com um PDF ou um documento aberto cabe um só (o próximo toma o lugar); fotos, sem número máximo', () => {
    expect(maxFilesFor([])).toBe(Number.POSITIVE_INFINITY)
    expect(maxFilesFor(['jpeg', 'png'])).toBe(Number.POSITIVE_INFINITY)
    expect(maxFilesFor(['pdf'])).toBe(1)
    expect(maxFilesFor(['pptx'])).toBe(1)
    expect(maxFilesFor(['doc'])).toBe(1)
  })
})

describe('Converter PDF: o que o endereço antigo pediu', () => {
  it('?para= escolhe o destino do PDF', () => {
    expect(parseTarget('word')).toBe('word')
    expect(parseTarget('excel')).toBe('excel')
    expect(parseTarget('powerpoint')).toBe('powerpoint')
    expect(parseTarget('imagem')).toBe('imagem')
    expect(parseTarget('pdf')).toBeUndefined()
    expect(parseTarget(null)).toBeUndefined()
  })

  it('?de= diz o que se espera abrir', () => {
    expect(parseSource('word')).toBe('docx')
    expect(parseSource('excel')).toBe('xlsx')
    expect(parseSource('powerpoint')).toBe('pptx')
    expect(parseSource('imagens')).toBe('images')
    expect(parseSource('toString')).toBeUndefined()
    expect(parseSource(null)).toBeUndefined()
  })
})

describe('Converter PDF: o que impede', () => {
  it('tipos misturados e mais de um PDF ou documento', () => {
    expect(convertProblem({ source: 'mixed', count: 2, target: 'word' })).toBe('Converta um tipo de arquivo por vez: um PDF, um documento do Office ou imagens.')
    expect(convertProblem({ source: 'pdf', count: 2, target: 'word' })).toBe('Converta um PDF por vez.')
    expect(convertProblem({ source: 'docx', count: 2, target: 'word' })).toBe('Converta um documento por vez.')
    expect(convertProblem({ source: 'images', count: 60, target: 'word' })).toBeNull()
  })

  it('PDF curto sem texto não vai para o Word (é escaneado); para os outros destinos, vai', () => {
    const scanned = { pages: 3, hasText: false }
    expect(convertProblem({ source: 'pdf', count: 1, target: 'word', pdf: scanned })).toBe(documentErrorMessage('no-text'))
    expect(convertProblem({ source: 'pdf', count: 1, target: 'powerpoint', pdf: scanned })).toBeNull()
    expect(convertProblem({ source: 'pdf', count: 1, target: 'imagem', pdf: scanned })).toBeNull()
    // Longo, com as primeiras páginas só de imagem: quem responde é a conversão, como antes.
    expect(convertProblem({ source: 'pdf', count: 1, target: 'word', pdf: { pages: 6, hasText: false } })).toBeNull()
    expect(convertProblem({ source: 'pdf', count: 1, target: 'word', pdf: { pages: 3, hasText: true } })).toBeNull()
  })
})
