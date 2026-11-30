import { describe, expect, it } from 'vitest'
import { concat, jpegBytes, pngBytes } from '../../test/image-bytes'
import { ftypBytes } from '../../test/video-bytes'
import { checkPdfFile } from './inspect'
import { DOCUMENT_ERROR_CODES, conversionNotes, documentErrorMessage, pdfRejectionMessage } from './messages'
import { docxOutputName } from './output-name'
import { detectDocument, isPdf } from './signature'

describe('reconhecer PDF pelo conteúdo', () => {
  it('aceita o cabeçalho no começo ou depois de um pouco de lixo', () => {
    expect(isPdf(concat('%PDF-1.7\n'))).toBe(true)
    expect(isPdf(concat(new Uint8Array(200), '%PDF-1.4'))).toBe(true)
    expect(isPdf(concat(new Uint8Array(1100), '%PDF-1.4'))).toBe(false)
    expect(isPdf(concat('PDF de mentira'))).toBe(false)
  })

  it.each([
    ['JPG', jpegBytes({ width: 4, height: 3 }), { kind: 'other', name: 'JPG', category: 'image' }],
    ['GIF', concat('GIF89a', [1, 0, 1, 0]), { kind: 'other', name: 'GIF', category: 'image' }],
    ['MP4', ftypBytes('isom'), { kind: 'other', name: 'MP4', category: 'video' }],
    ['docx', concat('PK', [3, 4], 'resto'), { kind: 'other', name: 'ZIP', category: 'office' }],
    ['texto', concat('olá'), { kind: 'unknown' }],
  ])('%s não é PDF, e diz o que é', (_, bytes, expected) => {
    expect(detectDocument(bytes)).toEqual(expected)
  })
})

describe('checkPdfFile', () => {
  it('aceita um PDF', async () => {
    expect(await checkPdfFile(new Blob([concat('%PDF-1.7\n')]))).toEqual({ ok: true })
  })

  it('recusa vazio, grande demais e o que não é PDF, com a extensão que tiver', async () => {
    expect(await checkPdfFile(new Blob([]))).toEqual({ ok: false, reason: { code: 'empty' } })
    expect(await checkPdfFile(new Blob([concat('%PDF-1.7')]), { maxFileBytes: 4, maxPages: 1 })).toEqual({ ok: false, reason: { code: 'too-large', maxBytes: 4 } })
    expect(await checkPdfFile(new File([pngBytes({ width: 4, height: 3 })], 'foto.pdf', { type: 'application/pdf' }))).toEqual({
      ok: false,
      reason: { code: 'not-pdf', name: 'PNG', category: 'image' },
    })
  })
})

describe('mensagens', () => {
  it('a recusa diz o que o arquivo é e o que fazer', () => {
    expect(pdfRejectionMessage({ code: 'not-pdf', name: 'PNG', category: 'image' })).toBe('Este arquivo é uma imagem (PNG). Escolha um arquivo PDF.')
    expect(pdfRejectionMessage({ code: 'not-pdf', name: 'ZIP', category: 'office' })).toContain('já é um documento')
    expect(pdfRejectionMessage({ code: 'not-pdf' })).toBe('Este arquivo não é um PDF. Escolha um arquivo PDF.')
    expect(pdfRejectionMessage({ code: 'too-large', maxBytes: 100 * 1024 * 1024 })).toContain('100 MB')
  })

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
