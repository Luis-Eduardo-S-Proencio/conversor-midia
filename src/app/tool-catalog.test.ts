import { describe, expect, it } from 'vitest'
import { ALL_TOOLS, CATEGORIES, FEATURED_TOOLS, RECOMMENDED_TOOL, openedKinds, toolById, toolByPath, toolsFor, toolsForOpened } from './tool-catalog'
import { PUBLIC_ROUTES } from '../../tests/e2e/routes'
import { TOOL_IDS } from './tool-routes'

const ids = (tools: readonly { id: string }[]) => tools.map((tool) => tool.id)

describe('catálogo de ferramentas', () => {
  it('toda ferramenta do catálogo tem como carregar, e vice-versa', () => {
    expect(TOOL_IDS.toSorted()).toEqual(ids(ALL_TOOLS).toSorted())
  })

  it('toda ferramenta e toda categoria passam pelos testes de acessibilidade e de layout (E2E)', () => {
    const tested = new Map<string, string>(PUBLIC_ROUTES.map(({ path, heading }) => [path, heading]))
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
      '/videos/recortar': 'Recortar vídeo',
      '/videos/comprimir': 'Comprimir vídeo',
      '/videos/extrair-audio': 'Extrair áudio',
      '/videos/resolucao': 'Mudar resolução',
      '/videos/converter': 'Converter vídeo',
      '/videos/gif': 'Criar GIF',
      '/documentos/converter': 'Converter PDF',
    }
    for (const [path, title] of Object.entries(known)) expect(toolByPath(path)?.title).toBe(title)
    expect(toolByPath('/videos')).toBeUndefined()
  })

  it('as mais procuradas existem', () => {
    expect(FEATURED_TOOLS.length).toBeGreaterThanOrEqual(8)
  })

  it('são 52 ferramentas (eram 64 antes do Converter PDF, do Proteger PDF e do OCR e extrair conteúdo)', () => {
    expect(ALL_TOOLS).toHaveLength(52)
  })

  it('a função em destaque aparece com o nome dela e abre a ferramenta que a reuniu, no lugar certo', () => {
    const featured = new Map(FEATURED_TOOLS.map((tool) => [tool.id, tool]))
    expect(featured.get('document-pdf-to-word')).toMatchObject({ title: 'PDF para Word', to: '/documentos/converter?para=word', media: 'document' })
    expect(featured.get('images-to-pdf')).toMatchObject({ title: 'Imagens para PDF', to: '/documentos/converter?de=imagens', receives: 'image' })
  })

  it('o Converter PDF recebe documentos e imagens', () => {
    expect(openedKinds(toolById('pdf-convert')).toSorted()).toEqual(['document', 'image'])
    expect(openedKinds(toolById('pdf-protect'))).toEqual(['document'])
  })
})

describe('"O que fazer com este arquivo?"', () => {
  it('um vídeo: o editor é o indicado, e unir fica de fora', () => {
    expect(RECOMMENDED_TOOL.video).toBe('video-edit')
    expect(ids(toolsForOpened('video', 1))).toContain('video-edit')
    expect(ids(toolsForOpened('video', 1))).not.toContain('video-join')
  })

  it('vários vídeos: só unir; vários sons: o editor (que os junta), converter e comprimir', () => {
    expect(ids(toolsForOpened('video', 2))).toEqual(['video-join'])
    expect(ids(toolsForOpened('audio', 2))).toEqual(['audio-edit', 'audio-convert', 'audio-compress'])
  })

  it('um som: o editor é o indicado, e gravar fica de fora', () => {
    expect(RECOMMENDED_TOOL.audio).toBe('audio-edit')
    expect(ids(toolsForOpened('audio', 1))).toEqual(['audio-edit', 'audio-convert', 'audio-compress'])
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

  it('PDF: as ferramentas de PDF; documento do Office: só o Converter PDF', () => {
    expect(ids(toolsForOpened('document', 1, 'pdf'))).toEqual(expect.arrayContaining(['pdf-convert', 'pdf-compress', 'pdf-sign', 'pdf-protect', 'pdf-ocr']))
    expect(ids(toolsForOpened('document', 1, 'docx'))).toEqual(['pdf-convert'])
    expect(ids(toolsForOpened('document', 1, 'xlsx'))).toEqual(['pdf-convert'])
    expect(ids(toolsForOpened('document', 1, 'pptx'))).toEqual(['pdf-convert'])
    expect(ids(toolsForOpened('document', 2, 'pdf'))).toContain('pdf-organize')
  })
})
