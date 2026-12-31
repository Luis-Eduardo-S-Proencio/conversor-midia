import { describe, expect, it } from 'vitest'
import { MARK_DEFAULTS, SUBTITLE_DEFAULTS, cuesAt, freeCorner, imageBox, imageShownAt, imagesInRanges, markLayout, placeAt, sanitizeImages, sanitizeMark, sanitizeSubtitles, subtitlesInRanges, type VideoImage } from './overlays'

const FRAME = { width: 1000, height: 500 }

describe('canto livre', () => {
  it('o primeiro continua embaixo, à direita; os seguintes não caem por cima', () => {
    expect(freeCorner([])).toBe('bottom-right')
    expect(freeCorner(['bottom-right'])).toBe('top-right')
    expect(freeCorner(['bottom-right', 'top-right'])).toBe('top-left')
    expect(freeCorner(['bottom-right', 'top-right', 'top-left'])).toBe('bottom-left')
    expect(freeCorner(['top-right'])).toBe('bottom-right')
  })

  it('com os quatro ocupados, volta ao de sempre', () => {
    expect(freeCorner(['bottom-right', 'top-right', 'top-left', 'bottom-left'])).toBe('bottom-right')
  })
})

describe('lugar no quadro', () => {
  it('margem de 3% do lado menor, nos cantos, no meio de cada lado e no centro', () => {
    const size = { width: 100, height: 50 }
    expect(placeAt('top-left', size, FRAME)).toEqual({ x: 15, y: 15 })
    expect(placeAt('bottom-right', size, FRAME)).toEqual({ x: 885, y: 435 })
    expect(placeAt('middle-center', size, FRAME)).toEqual({ x: 450, y: 225 })
    expect(placeAt('top-center', size, FRAME)).toEqual({ x: 450, y: 15 })
  })
})

describe('marca d’água', () => {
  it('a letra faz o texto ocupar a largura pedida', () => {
    // Cada letra mede 0,5 da letra a 100 px: "@seuperfil" (10 letras) mede 500 px.
    const layout = markLayout(MARK_DEFAULTS, FRAME, (text) => text.length * 50)
    expect(layout.size).toBe(50)
    expect(layout.width).toBe(270)
    expect(layout.height).toBe(75)
    expect(layout.font).toContain('50px')
  })

  it('o Worker recusa marca vazia ou fora do lugar e limita os números', () => {
    expect(sanitizeMark({ ...MARK_DEFAULTS, text: '  ' })).toBeUndefined()
    expect(sanitizeMark({ ...MARK_DEFAULTS, place: 'meio' as never })).toBeUndefined()
    expect(sanitizeMark({ ...MARK_DEFAULTS, scale: 500, opacity: 1 })).toMatchObject({ scale: 100, opacity: 10 })
  })
})

describe('legendas', () => {
  const subtitles = { ...SUBTITLE_DEFAULTS, name: 'fala.srt', cues: [{ start: 1, end: 2, text: 'Oi' }, { start: 2, end: 3, text: 'Tchau' }] }

  it('a legenda do instante, com o atraso', () => {
    expect(cuesAt(subtitles, 1.5).map((cue) => cue.text)).toEqual(['Oi'])
    expect(cuesAt(subtitles, 2).map((cue) => cue.text)).toEqual(['Tchau'])
    expect(cuesAt({ ...subtitles, shift: 1 }, 2.5).map((cue) => cue.text)).toEqual(['Oi'])
    expect(subtitlesInRanges(subtitles, [{ start: 5, end: 6 }])).toBe(false)
    expect(subtitlesInRanges({ ...subtitles, shift: 3 }, [{ start: 5, end: 6 }])).toBe(true)
  })

  it('o Worker limita o tamanho e o atraso e tira legendas vazias', () => {
    const result = sanitizeSubtitles({ ...subtitles, size: 40, shift: -900, cues: [...subtitles.cues, { start: 4, end: 3, text: 'x' }, { start: 5, end: 6, text: ' ' }] })
    expect(result).toMatchObject({ size: 14, shift: -600 })
    expect(result?.cues).toHaveLength(2)
    expect(sanitizeSubtitles({ ...subtitles, cues: [] })).toBeUndefined()
  })
})

describe('imagens', () => {
  const image: VideoImage = { id: 1, file: new Blob(['x']), name: 'logo.png', width: 200, height: 100, scale: 20, opacity: 80, place: 'top-left', range: null }

  it('a largura é a fração do quadro; a altura segue a proporção da imagem', () => {
    expect(imageBox(image, FRAME)).toEqual({ width: 200, height: 100, x: 15, y: 15 })
  })

  it('o vídeo todo ou só um trecho do original', () => {
    expect(imageShownAt(image, 99)).toBe(true)
    const part = { ...image, range: { start: 2, end: 4 } }
    expect([1, 2, 3.9, 4].map((time) => imageShownAt(part, time))).toEqual([false, true, true, false])
    expect(imagesInRanges([part], [{ start: 5, end: 9 }])).toEqual([])
    expect(imagesInRanges([part, image], [{ start: 3, end: 9 }])).toEqual([part, image])
  })

  it('o Worker recusa imagem sem arquivo e limita o trecho ao vídeo', () => {
    expect(sanitizeImages([{ ...image, file: 'x' as never }], 10)).toEqual([])
    expect(sanitizeImages([{ ...image, range: { start: 8, end: 30 } }], 10)[0]?.range).toEqual({ start: 8, end: 10 })
  })
})
