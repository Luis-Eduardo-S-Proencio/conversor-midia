import { describe, expect, it } from 'vitest'
import { PROCESSING_ERROR_CODES, batchLimitMessage, processingErrorMessage, rejectionMessage, webpFallbackNote } from './messages'

describe('rejectionMessage', () => {
  it('explica cada motivo de recusa em linguagem simples', () => {
    expect(rejectionMessage({ code: 'empty' })).toBe('O arquivo está vazio.')
    expect(rejectionMessage({ code: 'unsupported-format', formatName: 'SVG' })).toBe(
      'SVG não é aceito. Use JPG, PNG, WEBP, HEIC, AVIF, GIF, BMP ou TIFF.',
    )
    expect(rejectionMessage({ code: 'unsupported-format' })).toBe('Não foi possível abrir o arquivo: ele pode estar danificado ou não ser uma imagem. Use JPG, PNG, WEBP, HEIC, AVIF, GIF, BMP ou TIFF.')
    expect(rejectionMessage({ code: 'corrupt' })).toBe('Não foi possível ler a imagem. O arquivo pode estar corrompido.')
    expect(rejectionMessage({ code: 'too-many-pixels', megapixels: 400, maxMegapixels: 268.435456 })).toBe(
      'A imagem tem 400 megapixels, acima do limite que um navegador consegue abrir (268,4 megapixels).',
    )
  })
})

describe('processingErrorMessage', () => {
  it('tem mensagem própria, sem código técnico, para cada erro de processamento', () => {
    for (const code of PROCESSING_ERROR_CODES) {
      const message = processingErrorMessage(code)
      expect(message.length).toBeGreaterThan(10)
      expect(message).not.toContain(code)
    }
  })

  it('falta de memória do aparelho sugere uma saída', () => {
    expect(processingErrorMessage('canvas-unavailable')).toMatch(/memória/)
  })
})

describe('batchLimitMessage', () => {
  it('diz quantos ficaram de fora e quantos a ferramenta usa', () => {
    expect(batchLimitMessage(1, 9)).toBe('1 arquivo não foi incluído: esta ferramenta processa até 9 por vez.')
    expect(batchLimitMessage(3, 9)).toBe('3 arquivos não foram incluídos: esta ferramenta processa até 9 por vez.')
  })
})

describe('webpFallbackNote', () => {
  it('explica por que um WEBP saiu em outro formato (Safari, que não gera WEBP)', () => {
    expect(webpFallbackNote('jpeg')).toBe('Este navegador não gera WEBP: a imagem foi salva em JPG.')
    expect(webpFallbackNote('png')).toBe('Este navegador não gera WEBP: a imagem foi salva em PNG.')
  })
})
