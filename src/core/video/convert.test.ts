import { describe, expect, it } from 'vitest'
import {
  convertOutputName,
  convertPlan,
  convertTargets,
  convertedVideoBitrate,
  defaultTarget,
  defaultVideoMode,
  hasVideoModes,
  targetChoices,
  type ConvertSource,
} from './convert'

const everything = { video: true, audio: true }
const capable = { mp4: everything, mov: everything, webm: everything, mkv: everything }

/** Vídeo comum de celular: H.264 com som AAC, num navegador que refaz tudo. */
const source = (overrides: Partial<ConvertSource> = {}): ConvertSource => ({
  format: 'mp4',
  codec: 'avc',
  audioCodec: 'aac',
  rotated: false,
  reencodable: capable,
  ...overrides,
})

/** Firefox: refaz o vídeo, mas não gera som em AAC. */
const noAac = { mp4: { video: true, audio: false }, mov: { video: true, audio: false }, webm: everything, mkv: { video: true, audio: false } }

describe('convertTargets', () => {
  it('os formatos diferentes do original, na ordem MP4, MOV, WEBM, MKV', () => {
    expect(convertTargets('mp4')).toEqual(['mov', 'webm', 'mkv'])
    expect(convertTargets('mov')).toEqual(['mp4', 'webm', 'mkv'])
    expect(convertTargets('webm')).toEqual(['mp4', 'mov', 'mkv'])
    expect(convertTargets('mkv')).toEqual(['mp4', 'mov', 'webm'])
  })
})

describe('convertPlan', () => {
  it('MP4 e MOV entre si, com H.264 e AAC: tudo copiado, sem refazer', () => {
    expect(convertPlan(source(), 'mov', 'compatible')).toEqual({ target: 'mov', video: 'copy', audio: 'copy', blocked: null })
    expect(convertPlan(source({ format: 'mov' }), 'mp4', 'compatible')).toEqual({ target: 'mp4', video: 'copy', audio: 'copy', blocked: null })
  })

  it('cópia não depende do navegador: funciona mesmo sem conseguir refazer nada', () => {
    const none = { video: false, audio: false }
    const plan = convertPlan(source({ reencodable: { mp4: none, mov: none, webm: none, mkv: none } }), 'mov', 'compatible')
    expect(plan.blocked).toBeNull()
  })

  it('para WEBM: H.264 vira VP9 e AAC vira Opus', () => {
    expect(convertPlan(source(), 'webm', 'compatible')).toEqual({ target: 'webm', video: 'encode', audio: 'encode', blocked: null })
  })

  it('de WEBM para MP4 ou MOV: VP9 vira H.264 e Opus vira AAC, para tocar em todo lugar', () => {
    const webm = source({ format: 'webm', codec: 'vp9', audioCodec: 'opus' })
    expect(convertPlan(webm, 'mp4', 'compatible')).toEqual({ target: 'mp4', video: 'encode', audio: 'encode', blocked: null })
    expect(convertPlan(webm, 'mov', 'compatible')).toMatchObject({ video: 'encode', audio: 'encode' })
  })

  it('o que o WEBM comporta é copiado: VP9, VP8 e AV1; Opus e Vorbis', () => {
    for (const codec of ['vp9', 'vp8', 'av1']) {
      expect(convertPlan(source({ codec, audioCodec: 'opus' }), 'webm', 'compatible')).toMatchObject({ video: 'copy', audio: 'copy' })
    }
    expect(convertPlan(source({ codec: 'vp9', audioCodec: 'vorbis' }), 'webm', 'compatible')).toMatchObject({ video: 'copy', audio: 'copy' })
  })

  it('vídeo gravado em pé para WEBM: é refeito, porque o WEBM não guarda a rotação', () => {
    expect(convertPlan(source({ codec: 'vp9', rotated: true }), 'webm', 'compatible').video).toBe('encode')
    // MP4 e MOV guardam: continua cópia.
    expect(convertPlan(source({ rotated: true }), 'mov', 'compatible').video).toBe('copy')
  })

  it('som que não é AAC (PCM de câmera, MP3, Opus) é refeito em AAC no MP4 e no MOV; a imagem continua copiada', () => {
    for (const audioCodec of ['pcm-s16', 'mp3', 'opus']) {
      expect(convertPlan(source({ format: 'mov', audioCodec }), 'mp4', 'compatible')).toMatchObject({ video: 'copy', audio: 'encode' })
    }
  })

  it('para MKV: o que o MKV comporta é copiado (H.264, VP9, VP8, AV1; AAC, Opus, Vorbis, MP3, FLAC, AC-3, PCM)', () => {
    expect(convertPlan(source(), 'mkv', 'compatible')).toEqual({ target: 'mkv', video: 'copy', audio: 'copy', blocked: null })
    for (const codec of ['vp9', 'vp8', 'av1']) {
      for (const audioCodec of ['opus', 'vorbis']) {
        expect(convertPlan(source({ format: 'webm', codec, audioCodec }), 'mkv', 'compatible')).toMatchObject({ video: 'copy', audio: 'copy' })
      }
    }
    for (const audioCodec of ['mp3', 'flac', 'ac3', 'pcm-s16', 'pcm-s16be', 'pcm-s24']) {
      expect(convertPlan(source({ format: 'mov', audioCodec }), 'mkv', 'compatible')).toMatchObject({ video: 'copy', audio: 'copy' })
    }
    // ProRes e som que o MKV não guarda (μ-law) são refeitos: H.264 e AAC.
    expect(convertPlan(source({ format: 'mov', codec: 'prores', audioCodec: 'ulaw' }), 'mkv', 'compatible')).toMatchObject({ video: 'encode', audio: 'encode' })
  })

  it('de MKV: para MP4 e MOV, H.264 e AAC copiados; o resto refeito, como nos outros formatos', () => {
    const mkv = source({ format: 'mkv' })
    expect(convertPlan(mkv, 'mp4', 'compatible')).toMatchObject({ video: 'copy', audio: 'copy' })
    expect(convertPlan(mkv, 'webm', 'compatible')).toMatchObject({ video: 'encode', audio: 'encode' })
    expect(convertPlan(source({ format: 'mkv', codec: 'vp9', audioCodec: 'opus' }), 'webm', 'compatible')).toMatchObject({ video: 'copy', audio: 'copy' })
  })

  it('vídeo gravado em pé para MKV: é refeito, como no WEBM (muitos tocadores ignoram a rotação do MKV)', () => {
    expect(convertPlan(source({ rotated: true }), 'mkv', 'compatible')).toMatchObject({ video: 'encode', audio: 'copy' })
  })

  it('vídeo sem som: nada a fazer com o som', () => {
    expect(convertPlan(source({ audioCodec: null }), 'webm', 'compatible')).toEqual({ target: 'webm', video: 'encode', audio: null, blocked: null })
  })

  it('HEVC (iPhone) para MP4 ou MOV: "compatível" refaz em H.264; "rápido" copia o HEVC', () => {
    const iphone = source({ format: 'mov', codec: 'hevc' })
    expect(convertPlan(iphone, 'mp4', 'compatible')).toMatchObject({ video: 'encode', audio: 'copy', blocked: null })
    expect(convertPlan(iphone, 'mp4', 'fast')).toMatchObject({ video: 'copy', audio: 'copy', blocked: null })
    // Para WEBM não há escolha: o WEBM não comporta HEVC.
    expect(convertPlan(iphone, 'webm', 'fast')).toMatchObject({ video: 'encode', audio: 'encode' })
    // O MKV comporta o HEVC: a mesma escolha do MP4.
    expect(convertPlan(iphone, 'mkv', 'compatible')).toMatchObject({ video: 'encode', audio: 'copy' })
    expect(convertPlan(iphone, 'mkv', 'fast')).toMatchObject({ video: 'copy', audio: 'copy' })
  })

  it('o modo não muda nada quando o vídeo não é HEVC', () => {
    expect(convertPlan(source({ format: 'webm', codec: 'vp9', audioCodec: 'opus' }), 'mp4', 'fast').video).toBe('encode')
    expect(convertPlan(source(), 'mov', 'fast').video).toBe('copy')
  })

  it('bloqueado quando é preciso refazer algo que o navegador não consegue: primeiro o vídeo, depois o som', () => {
    const firefox = source({ format: 'webm', codec: 'vp9', audioCodec: 'opus', reencodable: noAac })
    expect(convertPlan(firefox, 'mp4', 'compatible').blocked).toBe('audio')
    const noHevc = { ...capable, mp4: { video: false, audio: false } }
    expect(convertPlan(source({ format: 'mov', codec: 'hevc', audioCodec: 'pcm-s16', reencodable: noHevc }), 'mp4', 'compatible').blocked).toBe('video')
    // Sem som para refazer, o AAC que falta não importa.
    expect(convertPlan(source({ format: 'webm', codec: 'vp9', audioCodec: null, reencodable: noAac }), 'mp4', 'compatible').blocked).toBeNull()
  })
})

describe('hasVideoModes', () => {
  it('só HEVC para MP4, MOV ou MKV oferece "compatível" ou "rápido"', () => {
    expect(hasVideoModes(source({ codec: 'hevc' }), 'mp4')).toBe(true)
    expect(hasVideoModes(source({ codec: 'hevc' }), 'mov')).toBe(true)
    expect(hasVideoModes(source({ codec: 'hevc' }), 'mkv')).toBe(true)
    expect(hasVideoModes(source({ codec: 'hevc' }), 'webm')).toBe(false)
    expect(hasVideoModes(source(), 'mov')).toBe(false)
    expect(hasVideoModes(source({ codec: 'vp9' }), 'mp4')).toBe(false)
  })
})

describe('defaultVideoMode', () => {
  it('"compatível" quando o navegador consegue refazer o HEVC; senão, "rápido"', () => {
    const iphone = source({ format: 'mov', codec: 'hevc' })
    expect(defaultVideoMode(iphone, 'mp4')).toBe('compatible')
    const noHevc = { ...capable, mp4: { video: false, audio: true } }
    expect(defaultVideoMode({ ...iphone, reencodable: noHevc }, 'mp4')).toBe('fast')
  })
})

describe('targetChoices e defaultTarget', () => {
  it('formato disponível quando algum modo funciona neste navegador', () => {
    expect(targetChoices(source())).toEqual([
      { target: 'mov', available: true },
      { target: 'webm', available: true },
      { target: 'mkv', available: true },
    ])
    // Firefox com WEBM com som: MP4 e MOV pedem AAC; o MKV copia o VP9 e o Opus.
    const firefox = source({ format: 'webm', codec: 'vp9', audioCodec: 'opus', reencodable: noAac })
    expect(targetChoices(firefox)).toEqual([
      { target: 'mp4', available: false },
      { target: 'mov', available: false },
      { target: 'mkv', available: true },
    ])
    expect(defaultTarget(targetChoices(firefox))).toBe('mkv')
    // MKV no Firefox, com som que precisa ser refeito: nenhum formato.
    const mkv = source({ format: 'mkv', codec: 'avc', audioCodec: 'flac', reencodable: { ...noAac, webm: { video: false, audio: true } } })
    expect(defaultTarget(targetChoices(mkv))).toBeUndefined()
    // HEVC sem decodificador: o "rápido" (cópia) ainda leva para MP4.
    const none = { video: false, audio: false }
    const iphone = source({ format: 'mov', codec: 'hevc', reencodable: { mp4: none, mov: none, webm: none, mkv: none } })
    expect(targetChoices(iphone)).toEqual([
      { target: 'mp4', available: true },
      { target: 'webm', available: false },
      { target: 'mkv', available: true },
    ])
  })

  it('o primeiro disponível, na ordem MP4, MOV, WEBM, MKV', () => {
    expect(defaultTarget(targetChoices(source({ format: 'mov' })))).toBe('mp4')
    expect(defaultTarget(targetChoices(source()))).toBe('mov')
    expect(defaultTarget([{ target: 'mp4', available: false }, { target: 'mov', available: true }])).toBe('mov')
  })
})

describe('convertedVideoBitrate', () => {
  const tenSeconds = { original: { width: 1920, height: 1080 }, duration: 10, audioBitrate: 128_000 }
  const bytesFor = (videoBitrate: number) => ((videoBitrate + 128_000) * 10) / 8

  it('qualidade alta quando o original tem taxa de sobra', () => {
    // 1080p a 20 Mbit/s (câmera) para H.264: a taxa de qualidade alta do 1080p (6 Mbit/s).
    expect(convertedVideoBitrate({ ...tenSeconds, codec: 'avc', originalBytes: bytesFor(20_000_000) }, 'mp4')).toBe(6_000_000)
    // Para VP9, que precisa de cerca de 60% da taxa.
    expect(convertedVideoBitrate({ ...tenSeconds, codec: 'avc', originalBytes: bytesFor(20_000_000) }, 'webm')).toBe(3_600_000)
  })

  it('nunca acima do que o original tem, contando a eficiência de cada codec: o arquivo não cresce à toa', () => {
    // H.264 a 2 Mbit/s para VP9: no máximo 2 × 0,6 = 1,2 Mbit/s.
    expect(convertedVideoBitrate({ ...tenSeconds, codec: 'avc', originalBytes: bytesFor(2_000_000) }, 'webm')).toBe(1_200_000)
    // VP9 a 1 Mbit/s para H.264: H.264 precisa de mais, até 1 ÷ 0,6 ≈ 1,67 Mbit/s.
    expect(convertedVideoBitrate({ ...tenSeconds, codec: 'vp9', originalBytes: bytesFor(1_000_000) }, 'mp4')).toBe(1_667_000)
    // HEVC do iPhone a 3 Mbit/s para H.264: até 5 Mbit/s.
    expect(convertedVideoBitrate({ ...tenSeconds, codec: 'hevc', originalBytes: bytesFor(3_000_000) }, 'mp4')).toBe(5_000_000)
  })

  it('codec desconhecido conta como H.264; nunca abaixo do mínimo', () => {
    expect(convertedVideoBitrate({ ...tenSeconds, codec: 'prores', originalBytes: bytesFor(2_000_000) }, 'mp4')).toBe(2_000_000)
    expect(convertedVideoBitrate({ ...tenSeconds, codec: 'avc', originalBytes: bytesFor(0) }, 'mp4')).toBe(100_000)
  })
})

describe('convertOutputName', () => {
  it('o mesmo nome, com a extensão nova', () => {
    expect(convertOutputName('praia.MOV', 'mp4')).toBe('praia.mp4')
    expect(convertOutputName('clipe.webm', 'mov')).toBe('clipe.mov')
    expect(convertOutputName('.mp4', 'webm')).toBe('video.webm')
  })
})
