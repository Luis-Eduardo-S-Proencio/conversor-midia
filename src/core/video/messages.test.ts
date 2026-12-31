import { describe, expect, it } from 'vitest'
import { VIDEO_ERROR_CODES, incompleteNotice, videoErrorMessage, videoRejectionMessage } from './messages'

describe('incompleteNotice', () => {
  it('diz quanto do vídeo dá para usar', () => {
    expect(incompleteNotice({ duration: 3.9, declaredDuration: 10.005 })).toBe('Este arquivo está incompleto: apenas os primeiros 0:03 de 0:10 podem ser usados. Se possível, use outra cópia do vídeo.')
    expect(incompleteNotice({ duration: 0.2, declaredDuration: 75 }, 'viagem.mp4')).toBe('viagem.mp4 está incompleto: apenas os primeiros 0:01 de 1:15 podem ser usados. Se possível, use outra cópia do vídeo.')
  })

  it('arquivo inteiro: nada', () => {
    expect(incompleteNotice({ duration: 10 })).toBeNull()
  })
})

describe('videoRejectionMessage', () => {
  it('explica a recusa em linguagem simples', () => {
    expect(videoRejectionMessage({ code: 'empty' })).toBe('O arquivo está vazio.')
    expect(videoRejectionMessage({ code: 'unsupported-format', formatName: 'AVI' })).toBe('AVI não é aceito. Use MP4, MOV ou WEBM.')
    expect(videoRejectionMessage({ code: 'unsupported-format' })).toBe('Não foi possível abrir o arquivo: ele pode estar danificado ou não ser um vídeo. Use MP4, MOV ou WEBM.')
  })

  it('nas ferramentas que abrem MKV, a lista diz isso', () => {
    expect(videoRejectionMessage({ code: 'unsupported-format', formatName: 'AVI' }, 'MP4, MOV, WEBM ou MKV')).toBe('AVI não é aceito. Use MP4, MOV, WEBM ou MKV.')
    expect(videoErrorMessage('no-video', 'MP4, MOV, WEBM ou MKV')).toBe('Não há vídeo neste arquivo. Escolha um vídeo MP4, MOV, WEBM ou MKV.')
    expect(videoErrorMessage('no-video')).toBe('Não há vídeo neste arquivo. Escolha um vídeo MP4, MOV ou WEBM.')
  })

  it('diz o que o arquivo é quando não é vídeo', () => {
    expect(videoRejectionMessage({ code: 'unsupported-format', formatName: 'JPG', category: 'image' })).toBe(
      'Este arquivo é uma imagem (JPG). Escolha um vídeo MP4, MOV ou WEBM.',
    )
    expect(videoRejectionMessage({ code: 'unsupported-format', formatName: 'MP3', category: 'audio' })).toBe(
      'Este arquivo contém apenas áudio (MP3). Escolha um vídeo MP4, MOV ou WEBM.',
    )
  })
})

describe('videoErrorMessage', () => {
  it('toda falha tem mensagem, sem detalhe técnico', () => {
    for (const code of VIDEO_ERROR_CODES) {
      const message = videoErrorMessage(code)
      expect(message.length).toBeGreaterThan(20)
      expect(message).not.toMatch(/error|exception|undefined/i)
    }
  })
})
