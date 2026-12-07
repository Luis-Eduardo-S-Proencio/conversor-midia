import { describe, expect, it } from 'vitest'
import { concat } from '../../test/image-bytes'
import { DOCUMENT_ERROR_CODES, conversionNotes, documentErrorMessage } from './messages'
import { docxOutputName } from './output-name'
import { isPdf } from './signature'

describe('reconhecer PDF pelo conteúdo', () => {
  it('aceita o cabeçalho no começo ou depois de um pouco de lixo', () => {
    expect(isPdf(concat('%PDF-1.7\n'))).toBe(true)
    expect(isPdf(concat(new Uint8Array(200), '%PDF-1.4'))).toBe(true)
    expect(isPdf(concat(new Uint8Array(1100), '%PDF-1.4'))).toBe(false)
    expect(isPdf(concat('PDF de mentira'))).toBe(false)
  })
})

describe('mensagens', () => {
  it('toda falha tem mensagem própria', () => {
    const messages = DOCUMENT_ERROR_CODES.map(documentErrorMessage)
    expect(new Set(messages).size).toBe(DOCUMENT_ERROR_CODES.length)
    expect(documentErrorMessage('too-many-pages')).toContain('500 páginas')
  })

  it('observações do resultado, no singular e no plural', () => {
    expect(conversionNotes({ scannedPages: 0, drawingPages: 0, missingImages: 0 })).toEqual([])
    expect(conversionNotes({ scannedPages: 1, drawingPages: 0, missingImages: 1 })).toEqual([
      '1 página é uma imagem (escaneada): entrou como figura, sem texto para editar.',
      '1 figura não pôde ser lida e ficou de fora.',
    ])
    expect(conversionNotes({ scannedPages: 3, drawingPages: 2, missingImages: 2 })[0]).toMatch(/^3 páginas são imagens/)
    expect(conversionNotes({ scannedPages: 3, drawingPages: 2, missingImages: 2 })).toHaveLength(3)
  })
})

it('nome do arquivo de saída', () => {
  expect(docxOutputName('Contrato de locação.PDF')).toBe('Contrato de locação.docx')
  expect(docxOutputName('.pdf')).toBe('documento.docx')
  expect(docxOutputName('../../a:b.pdf')).toBe('a_b.docx')
})
