import { describe, expect, it } from 'vitest'
import { concat, jpegBytes, pngBytes, webpLossy } from '../test/image-bytes'
import { ebmlBytes, ftypBytes } from '../test/video-bytes'
import { kindFromBytes } from './file-kind'
import { describeMedia, mediaKindOf, planOpening } from './media-kind'

/** O caminho de quem abre um arquivo: o tipo pelo conteúdo (nunca pela extensão) e, dele, o grupo de ferramentas. */
const detectMediaKind = (bytes: Uint8Array) => mediaKindOf(kindFromBytes(bytes))
const detectMedia = (bytes: Uint8Array) => describeMedia(kindFromBytes(bytes))

describe('detectMediaKind', () => {
  it.each([
    ['JPG', jpegBytes({ width: 4, height: 3 })],
    ['PNG', pngBytes({ width: 4, height: 3 })],
    ['WEBP', webpLossy(4, 3)],
    ['GIF', concat('GIF89a', [1, 0, 1, 0])],
    ['HEIC', ftypBytes('heic')],
    ['AVIF', ftypBytes('avif')],
  ])('reconhece %s como imagem', (_, bytes) => {
    expect(detectMediaKind(bytes)).toBe('image')
  })

  it.each([
    ['MP4', ftypBytes('isom')],
    ['MOV', ftypBytes('qt  ')],
    ['WEBM', ebmlBytes('webm')],
  ])('reconhece %s como vídeo', (_, bytes) => {
    expect(detectMediaKind(bytes)).toBe('video')
  })

  it.each([
    ['M4A', ftypBytes('M4A ')],
    ['MP3 com etiqueta', concat('ID3', [4, 0, 0, 0, 0, 0, 0])],
    ['MP3 sem etiqueta', new Uint8Array([0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0])],
    ['AAC', new Uint8Array([0xff, 0xf1, 0x50, 0x80, 0, 0, 0, 0])],
    ['WAV', concat('RIFF', [0, 0, 0, 0], 'WAVEfmt ')],
    ['OGG', concat('OggS', [0, 2])],
    ['FLAC', concat('fLaC', [0, 0])],
  ])('reconhece %s como som', (_, bytes) => {
    expect(detectMediaKind(bytes)).toBe('audio')
  })

  it('reconhece PDF como documento', () => {
    expect(detectMediaKind(concat('%PDF-1.7\n'))).toBe('document')
    expect(detectMedia(concat('%PDF-1.7\n'))).toEqual({ kind: 'document', fileKind: 'pdf', formatLabel: 'PDF' })
  })

  it('reconhece Word, Excel e PowerPoint pelos nomes de dentro do pacote', () => {
    expect(detectMedia(concat('PK', [3, 4], 'word/document.xml'))?.fileKind).toBe('docx')
    expect(detectMedia(concat('PK', [3, 4], 'xl/workbook.xml'))?.fileKind).toBe('xlsx')
    expect(detectMedia(concat('PK', [3, 4], 'ppt/presentation.xml'))?.fileKind).toBe('pptx')
  })

  it('os formatos de 97 a 2003 também são documentos', () => {
    expect((['doc', 'xls', 'ppt'] as const).map(mediaKindOf)).toEqual(['document', 'document', 'document'])
    expect(mediaKindOf('locked-office')).toBeNull()
  })

  it.each([
    ['ZIP comum', concat('PK', [3, 4], 'foto.jpg')],
    ['texto', concat('olá, isto não é mídia')],
    ['vazio', new Uint8Array()],
  ])('recusa %s', (_, bytes) => {
    expect(detectMediaKind(bytes)).toBeNull()
  })
})

describe('detectMedia', () => {
  it.each([
    ['JPG', jpegBytes({ width: 4, height: 3 }), 'image'],
    ['PNG', pngBytes({ width: 4, height: 3 }), 'image'],
    ['WEBP', webpLossy(4, 3), 'image'],
    ['HEIC', ftypBytes('heic'), 'image'],
    ['MP4', ftypBytes('isom'), 'video'],
    ['MOV', ftypBytes('qt  '), 'video'],
    ['WEBM', ebmlBytes('webm'), 'video'],
    ['MKV', ebmlBytes('matroska'), 'video'],
  ])('dá o tipo e o nome do formato de %s, pelo conteúdo', (label, bytes, kind) => {
    expect(detectMedia(bytes)).toMatchObject({ kind, formatLabel: label })
  })
})

describe('planOpening', () => {
  it.each(['image', 'video', 'document', 'audio'] as const)('leva vários do tipo %s juntos', (kind) => {
    expect(planOpening([{ name: 'a', kind }, { name: 'b', kind }])).toEqual({ ok: true, kind, count: 2 })
    expect(planOpening([{ name: 'a', kind }])).toEqual({ ok: true, kind, count: 1 })
  })

  it('diz qual arquivo não é aceito', () => {
    const plan = planOpening([
      { name: 'a.jpg', kind: 'image' },
      { name: 'programa.exe', kind: null },
    ])
    expect(plan).toEqual({ ok: false, message: expect.stringContaining('"programa.exe"') })
  })

  it('documento do Office com senha: diz que é a senha, e não que o formato é desconhecido', () => {
    const plan = planOpening([{ name: 'contrato.docx', kind: null, fileKind: 'locked-office' }])
    expect(plan).toEqual({ ok: false, message: expect.stringContaining('protegido por senha') })
  })

  it('não mistura tipos', () => {
    const plan = planOpening([
      { name: 'a.jpg', kind: 'image' },
      { name: 'b.mp4', kind: 'video' },
    ])
    expect(plan).toEqual({ ok: false, message: expect.stringContaining('arquivos de um tipo só') })
  })

  it('documentos do Office, um de cada vez', () => {
    const plan = planOpening([
      { name: 'a.docx', kind: 'document', fileKind: 'docx' },
      { name: 'b.pdf', kind: 'document', fileKind: 'pdf' },
    ])
    expect(plan).toEqual({ ok: false, message: expect.stringContaining('um de cada vez') })
  })

  it('explica quando nada foi escolhido', () => {
    expect(planOpening([])).toEqual({ ok: false, message: 'Nenhum arquivo foi escolhido.' })
  })
})
