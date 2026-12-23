import { describe, expect, it } from 'vitest'
import { HOMES } from './catalog/homes'
import { ALL_TOOLS, CATEGORIES, FEATURED_TOOLS, RECOMMENDED_TOOL, openedKinds, toolById, toolByPath, toolsFor, toolsForOpened } from './tool-catalog'
import { PUBLIC_ROUTES } from '../../tests/e2e/routes'
import { TOOL_IDS } from './tool-routes'

const ids = (tools: readonly { id: string }[]) => tools.map((tool) => tool.id)

describe('catálogo de ferramentas', () => {
  it('toda ferramenta do catálogo tem como carregar, e vice-versa', () => {
    expect(TOOL_IDS.toSorted()).toEqual(ids(ALL_TOOLS).toSorted())
  })

  it('toda ferramenta e toda categoria passam pelos testes de acessibilidade e de layout (E2E)', () => {
    const tested = new Map<string, string | RegExp>(PUBLIC_ROUTES.map(({ path, heading }) => [path, heading]))
    for (const page of [...ALL_TOOLS, ...CATEGORIES]) expect(tested.get(page.to), page.to).toBe(page.title)
  })

  it('identificadores e endereços não se repetem, nem os das funções', () => {
    const features = ALL_TOOLS.flatMap((tool) => tool.features ?? [])
    expect(new Set([...ids(ALL_TOOLS), ...ids(features)]).size).toBe(ALL_TOOLS.length + features.length)
    expect(new Set(ALL_TOOLS.map((tool) => tool.to)).size).toBe(ALL_TOOLS.length)
  })

  it('cada ferramenta mora na página da categoria dela', () => {
    for (const category of CATEGORIES) for (const tool of toolsFor(category.id)) expect(tool.to.startsWith(`${category.to}/`), tool.id).toBe(true)
  })

  it('a descrição cabe numa linha da lista no celular de 360 px', () => {
    for (const item of ALL_TOOLS.flatMap((tool) => [tool, ...(tool.features ?? [])])) expect(item.description.length, item.title).toBeLessThanOrEqual(32)
  })

  it('os endereços que já existiam continuam os mesmos', () => {
    const known = {
      '/imagens/converter': 'Converter imagem',
      '/imagens/comprimir': 'Comprimir imagem',
      '/imagens/editar': 'Editar imagem',
      '/imagens/melhorar': 'Melhorar imagem',
      '/imagens/colagem': 'Criar colagem',
      '/videos/editar': 'Editar vídeo',
      '/videos/comprimir': 'Comprimir vídeo',
      '/videos/converter': 'Converter vídeo',
      '/videos/gif': 'Criar GIF',
      '/documentos/converter': 'Converter PDF',
    }
    for (const [path, title] of Object.entries(known)) expect(toolByPath(path)?.title).toBe(title)
    expect(toolByPath('/videos')).toBeUndefined()
  })

  it('os destaques do Início: os dois editores e seis ferramentas, de todos os tipos de arquivo', () => {
    expect(FEATURED_TOOLS.map((tool) => tool.id).slice(0, 2)).toEqual(['image-edit', 'video-edit'])
    expect(FEATURED_TOOLS).toHaveLength(8)
    expect(new Set(FEATURED_TOOLS.map((tool) => tool.media))).toEqual(new Set(['image', 'video', 'document', 'audio']))
  })

  it('são 34 (eram 89): as da reestruturação, sem o Metadados (que saiu a pedido), o Transcrever áudio, da fase 7, e as duas de planilhas', () => {
    expect(ALL_TOOLS).toHaveLength(34)
    expect(ids(ALL_TOOLS).toSorted()).toEqual(HOMES.map((home) => home.id).toSorted())
  })

  it('a função em destaque aparece com o nome dela e abre a ferramenta que a reuniu, no lugar certo', () => {
    const featured = new Map(FEATURED_TOOLS.map((tool) => [tool.id, tool]))
    expect(featured.get('document-pdf-to-word')).toMatchObject({ title: 'PDF para Word', to: '/documentos/converter?para=word', media: 'document' })
    expect(featured.get('audio-transcribe')).toMatchObject({ title: 'Transcrever áudio', to: '/audio/transcrever', media: 'audio' })
  })

  it('o Converter PDF recebe documentos e imagens', () => {
    expect(openedKinds(toolById('pdf-convert')).toSorted()).toEqual(['document', 'image'])
    expect(openedKinds(toolById('pdf-protect'))).toEqual(['document'])
  })

  it('o Transcrever áudio recebe sons e vídeos', () => {
    expect(openedKinds(toolById('audio-transcribe')).toSorted()).toEqual(['audio', 'video'])
  })

  it('o ZIP recebe qualquer arquivo', () => {
    expect(openedKinds(toolById('util-zip'))).toEqual(['document'])
  })
})

describe('"O que fazer com este arquivo?"', () => {
  it('um vídeo: o editor é o indicado, e a transcrição também é oferecida, com o próprio nome', () => {
    expect(RECOMMENDED_TOOL.video).toBe('video-edit')
    expect(ids(toolsForOpened('video', 1, 'mp4'))).toEqual(['video-edit', 'video-compress', 'video-convert', 'video-gif', 'video-transcribe'])
    expect(toolsForOpened('video', 1, 'mp4').at(-1)).toMatchObject({ title: 'Transcrever vídeo', to: '/audio/transcrever?de=video' })
  })

  it('vários vídeos: só o editor (que os une); vários sons: o editor (que os junta), converter e comprimir (transcrever é um por vez)', () => {
    expect(ids(toolsForOpened('video', 2, 'mp4'))).toEqual(['video-edit'])
    expect(ids(toolsForOpened('video', 2, 'mkv'))).toEqual(['video-edit'])
    expect(ids(toolsForOpened('audio', 2))).toEqual(['audio-edit', 'audio-convert', 'audio-compress'])
  })

  it('um som: o editor é o indicado, e gravar fica de fora', () => {
    expect(RECOMMENDED_TOOL.audio).toBe('audio-edit')
    expect(ids(toolsForOpened('audio', 1))).toEqual(['audio-edit', 'audio-convert', 'audio-compress', 'audio-transcribe'])
  })

  it('imagens: o editor é o indicado, com uma ou várias; colagem e comparar, a partir de duas', () => {
    expect(RECOMMENDED_TOOL.image).toBe('image-edit')
    expect(ids(toolsForOpened('image', 1))[0]).toBe('image-edit')
    expect(ids(toolsForOpened('image', 1))).not.toContain('image-collage')
    expect(ids(toolsForOpened('image', 3))).toContain('image-edit')
    expect(ids(toolsForOpened('image', 3))).not.toContain('image-background')
    expect(ids(toolsForOpened('image', 2))).toEqual(expect.arrayContaining(['image-collage', 'image-compare', 'images-to-pdf']))
    expect(toolsForOpened('image', 2).find((tool) => tool.id === 'images-to-pdf')?.to).toBe('/documentos/converter?de=imagens')
    expect(ids(toolsForOpened('document', 1, 'pdf'))).not.toContain('images-to-pdf')
  })

  it('PDF: as ferramentas de PDF; documento do Office: o Converter PDF e, nas planilhas, as ferramentas delas', () => {
    expect(ids(toolsForOpened('document', 1, 'pdf'))).toEqual(expect.arrayContaining(['pdf-convert', 'pdf-compress', 'pdf-sign', 'pdf-protect', 'pdf-ocr']))
    expect(ids(toolsForOpened('document', 1, 'docx'))).toEqual(['pdf-convert'])
    expect(ids(toolsForOpened('document', 1, 'xlsx')).toSorted()).toEqual(['pdf-convert', 'sheet-dedupe', 'sheet-merge'])
    // O XLS não vai ao Remover linhas duplicadas: ela muda o próprio arquivo, e só o XLSX guarda tudo.
    expect(ids(toolsForOpened('document', 1, 'xls')).toSorted()).toEqual(['pdf-convert', 'sheet-merge'])
    expect(ids(toolsForOpened('document', 3, 'xlsx'))).toContain('sheet-merge')
    expect(ids(toolsForOpened('document', 1, 'pptx'))).toEqual(['pdf-convert'])
    for (const kind of ['doc', 'ppt'] as const) expect(ids(toolsForOpened('document', 1, kind)), kind).toEqual(['pdf-convert'])
    expect(ids(toolsForOpened('document', 2, 'pdf'))).toContain('pdf-organize')
    // Juntar precisa de dois; as outras trabalham com um por vez.
    expect(ids(toolsForOpened('document', 2, 'pdf'))).toContain('pdf-merge')
    expect(ids(toolsForOpened('document', 1, 'pdf'))).not.toContain('pdf-merge')
    expect(ids(toolsForOpened('document', 1, 'pdf'))).toEqual(expect.arrayContaining(['pdf-split', 'pdf-rotate', 'pdf-extract-pages', 'pdf-watermark', 'pdf-numbers']))
    expect(ids(toolsForOpened('document', 2, 'pdf'))).not.toContain('pdf-split')
  })

  it('Metadados não é mais oferecido: saiu do site a pedido (15/12/2026)', () => {
    expect(ids(toolsForOpened('image', 3))).not.toContain('image-metadata')
    expect(ids(toolsForOpened('document', 1, 'pdf'))).not.toContain('pdf-metadata')
  })
})
