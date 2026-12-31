import { describe, expect, it } from 'vitest'
import { TARGET_MARGIN, compressedSize, compressedVideoBitrate, estimateCompressedBytes, keepsOriginal, overLimitNote, planForTarget } from './compress'

describe('overLimitNote', () => {
  const target = { maxBytes: 20 * 1024 * 1024, maxShortSide: null }

  it('passou do limite: diz o tamanho e o que fazer', () => {
    expect(overLimitNote(21.5 * 1024 * 1024, target)).toBe('O arquivo ficou com 21,5 MB, acima do limite de 20 MB. Escolha um tamanho menor para o vídeo caber.')
  })

  it('dentro do limite ou sem limite: nada', () => {
    expect(overLimitNote(20 * 1024 * 1024, target)).toBeUndefined()
    expect(overLimitNote(21_500_000, undefined)).toBeUndefined()
  })
})

describe('compressedSize', () => {
  it('Leve mantém a resolução; Média limita a 1080p; Forte a 720p, deitado ou em pé', () => {
    expect(compressedSize({ width: 3840, height: 2160 }, 'light')).toEqual({ width: 3840, height: 2160 })
    expect(compressedSize({ width: 3840, height: 2160 }, 'balanced')).toEqual({ width: 1920, height: 1080 })
    expect(compressedSize({ width: 1920, height: 1080 }, 'strong')).toEqual({ width: 1280, height: 720 })
    expect(compressedSize({ width: 1080, height: 1920 }, 'strong')).toEqual({ width: 720, height: 1280 })
  })

  it('nunca aumenta e sempre dá lados pares', () => {
    expect(compressedSize({ width: 576, height: 1024 }, 'strong')).toEqual({ width: 576, height: 1024 })
    expect(compressedSize({ width: 1081, height: 607 }, 'light')).toEqual({ width: 1082, height: 608 })
    expect(compressedSize({ width: 1366, height: 1366 }, 'strong')).toEqual({ width: 720, height: 720 })
  })
})

describe('compressedVideoBitrate', () => {
  it('1080p em H.264: cerca de 3,3, 1,8 e 0,5 Mbit/s nos três níveis (Forte já em 720p)', () => {
    expect(compressedVideoBitrate({ width: 1920, height: 1080 }, 'light', 'mp4')).toBe(3_300_000)
    expect(compressedVideoBitrate({ width: 1920, height: 1080 }, 'balanced', 'mp4')).toBe(1_800_000)
    expect(compressedVideoBitrate({ width: 1280, height: 720 }, 'strong', 'mp4')).toBeCloseTo(555_000, -4)
  })

  it('WEBM (VP9) usa menos taxa para a mesma qualidade, e há um mínimo', () => {
    expect(compressedVideoBitrate({ width: 1920, height: 1080 }, 'balanced', 'webm')).toBe(1_080_000)
    expect(compressedVideoBitrate({ width: 160, height: 120 }, 'strong', 'mp4')).toBe(100_000)
  })
})

describe('estimateCompressedBytes', () => {
  it('soma vídeo e som (copiado) pela duração, com a folga do arquivo', () => {
    // 10 s a 1,8 Mbit/s de vídeo e 128 kbit/s de som ≈ 2,46 MB.
    expect(estimateCompressedBytes({ duration: 10, originalBytes: 20_000_000, audioBitrate: 128_000 }, 1_800_000)).toEqual({
      bytes: 2_458_200,
      worthIt: true,
    })
  })

  it('sem ganho real (90% do original ou mais), avisa que não vale a pena', () => {
    expect(estimateCompressedBytes({ duration: 10, originalBytes: 2_500_000, audioBitrate: 128_000 }, 1_800_000).worthIt).toBe(false)
    expect(estimateCompressedBytes({ duration: 10, originalBytes: 2_500_000, audioBitrate: null }, 1_800_000).bytes).toBe(2_295_000)
  })

  it('resultado do mesmo tamanho ou maior: mantém o original', () => {
    expect(keepsOriginal(100, 100)).toBe(true)
    expect(keepsOriginal(99, 100)).toBe(false)
  })
})

describe('planForTarget (comprimir até X MB)', () => {
  const MB = 1024 * 1024
  const fullHd = { width: 1920, height: 1080 }
  /** Tamanho que o plano daria: vídeo na taxa escolhida + som, com a folga do arquivo. */
  const bytesOf = (bitrate: number, audio: number, seconds: number) => ((bitrate + audio) * seconds * 1.02) / 8

  it('WhatsApp (até 64 MB, 720p): 1 minuto de 1080p cabe em 720p, sem passar do limite', () => {
    const plan = planForTarget(
      { size: fullHd, duration: 60, originalBytes: 150 * MB, audioBitrate: 128_000 },
      { maxBytes: 64 * MB, maxShortSide: 720 },
      'mp4',
    )
    expect(plan.size).toEqual({ width: 1280, height: 720 })
    expect(plan.fits).toBe(true)
    expect(bytesOf(plan.bitrate, 128_000, 60)).toBeLessThanOrEqual(64 * MB * TARGET_MARGIN + 8_000)
  })

  it('a taxa sai da conta do prompt: (alvo × 8 ÷ duração) − som, com 5% de folga', () => {
    const plan = planForTarget(
      { size: fullHd, duration: 100, originalBytes: 500 * MB, audioBitrate: 128_000 },
      { maxBytes: 20 * MB, maxShortSide: null },
      'mp4',
    )
    const expected = (20 * MB * 8 * TARGET_MARGIN) / (100 * 1.02) - 128_000
    expect(plan.bitrate).toBeCloseTo(expected, -3)
  })

  it('pouca taxa por segundo: desce a resolução em vez de borrar 1080p', () => {
    const plan = planForTarget(
      { size: fullHd, duration: 300, originalBytes: 800 * MB, audioBitrate: 96_000 },
      { maxBytes: 20 * MB, maxShortSide: null },
      'mp4',
    )
    expect(Math.min(plan.size.width, plan.size.height)).toBe(360)
    expect(plan.fits).toBe(true)
  })

  it('vídeo longo demais para o limite: avisa que não cabe', () => {
    const plan = planForTarget(
      { size: fullHd, duration: 3600, originalBytes: 2000 * MB, audioBitrate: 128_000 },
      { maxBytes: 10 * MB, maxShortSide: null },
      'mp4',
    )
    expect(plan.fits).toBe(false)
  })

  it('nunca acima da taxa do original: um vídeo já leve não incha para "aproveitar" o limite', () => {
    const source = { size: { width: 1280, height: 720 }, duration: 10, originalBytes: 2 * MB, audioBitrate: 64_000 }
    const plan = planForTarget(source, { maxBytes: 64 * MB, maxShortSide: 720 }, 'mp4')
    const originalVideo = (2 * MB * 8) / 10 - 64_000
    expect(plan.bitrate).toBeLessThanOrEqual(originalVideo + 1000)
  })

  it('nunca aumenta a resolução nem passa do limite do destino', () => {
    const small = planForTarget(
      { size: { width: 640, height: 360 }, duration: 10, originalBytes: 5 * MB, audioBitrate: null },
      { maxBytes: 64 * MB, maxShortSide: 720 },
      'mp4',
    )
    expect(small.size).toEqual({ width: 640, height: 360 })
    const portrait = planForTarget(
      { size: { width: 1080, height: 1920 }, duration: 20, originalBytes: 60 * MB, audioBitrate: 128_000 },
      { maxBytes: 64 * MB, maxShortSide: 720 },
      'mp4',
    )
    expect(portrait.size).toEqual({ width: 720, height: 1280 })
  })
})

