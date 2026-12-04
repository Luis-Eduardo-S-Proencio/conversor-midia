import { describe, expect, it } from 'vitest'
import { convertPlan, defaultVideoMode, targetChoices, type ConvertSource } from '../../../core/video/convert'
import { noTargetExplanation, parseConvertOutput } from './settings'

describe('saída pedida no endereço', () => {
  it('o endereço do Extrair áudio (?saida=som) abre em "Só o som"; o resto, em "Vídeo"', () => {
    expect(parseConvertOutput('som')).toBe('audio')
    expect(parseConvertOutput(null)).toBe('video')
    expect(parseConvertOutput('video')).toBe('video')
    expect(parseConvertOutput('outra')).toBe('video')
  })
})

describe('nenhum formato possível', () => {
  // Nos navegadores de teste sempre sobra ao menos o MKV (que copia quase tudo): o aviso "Conversão indisponível"
  // é conferido aqui. Vídeo gravado em pé com som PCM, num navegador que não refaz vídeo nem som: o MP4 copiaria a
  // imagem, mas precisa de AAC; o WEBM e o MKV (que não guardam a rotação) precisam refazer a imagem.
  it('explica o motivo de cada formato e sugere outro navegador', () => {
    const none = { video: false, audio: false }
    const source: ConvertSource = { format: 'mov', codec: 'avc', audioCodec: 'pcm-s16', rotated: true, reencodable: { mp4: none, mov: none, webm: none, mkv: none } }
    expect(targetChoices(source).every((choice) => !choice.available)).toBe(true)
    const plans = targetChoices(source).map((choice) => convertPlan(source, choice.target, defaultVideoMode(source, choice.target)))
    expect(noTargetExplanation(plans, source.codec)).toBe(
      'Para MP4, o som precisa ser refeito em AAC, e este navegador não gera esse formato de som. ' +
        'Para WEBM, o vídeo precisa ser refeito em VP9, e este navegador não consegue refazer vídeos H.264. ' +
        'Para MKV, o vídeo precisa ser refeito em H.264, e este navegador não consegue refazer vídeos H.264. ' +
        'Tente no Chrome, no Edge ou no Safari.',
    )
  })

  it('formatos com o mesmo motivo ficam juntos', () => {
    const none = { video: false, audio: false }
    const source: ConvertSource = { format: 'webm', codec: 'vp9', audioCodec: 'opus', rotated: false, reencodable: { mp4: none, mov: none, webm: none, mkv: none } }
    const plans = targetChoices(source)
      .filter((choice) => !choice.available)
      .map((choice) => convertPlan(source, choice.target, defaultVideoMode(source, choice.target)))
    expect(noTargetExplanation(plans, source.codec)).toBe('Para MP4 e MOV, o vídeo precisa ser refeito em H.264, e este navegador não consegue refazer vídeos VP9. Tente no Chrome, no Edge ou no Safari.')
  })
})
