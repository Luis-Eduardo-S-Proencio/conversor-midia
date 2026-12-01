import { describe, expect, it } from 'vitest'
import { ALL_TOOLS, CATEGORIES, FEATURED_TOOLS, RECOMMENDED_TOOL, toolByPath, toolsFor, toolsForOpened, toolsInGroup } from './tool-catalog'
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

  it('identificadores e endereços não se repetem', () => {
    expect(new Set(ids(ALL_TOOLS)).size).toBe(ALL_TOOLS.length)
    expect(new Set(ALL_TOOLS.map((tool) => tool.to)).size).toBe(ALL_TOOLS.length)
  })

  it('cada ferramenta mora na página da categoria dela, num grupo que existe', () => {
    for (const category of CATEGORIES) {
      const groups = category.groups.map((group) => group.id)
      for (const tool of toolsFor(category.id)) {
        expect(tool.to.startsWith(`${category.to}/`), tool.id).toBe(true)
        expect(groups, tool.id).toContain(tool.group)
      }
    }
    for (const tool of ALL_TOOLS) for (const place of tool.alsoIn ?? []) expect(CATEGORIES.find((item) => item.id === place.category)?.groups.map((group) => group.id), tool.id).toContain(place.group)
  })

  it('nenhum grupo fica vazio', () => {
    for (const category of CATEGORIES) for (const group of category.groups) expect(toolsInGroup(category.id, group.id).length, `${category.id}/${group.id}`).toBeGreaterThan(0)
  })

  it('a descrição cabe numa linha da lista no celular de 360 px', () => {
    for (const tool of ALL_TOOLS) expect(tool.description.length, tool.title).toBeLessThanOrEqual(32)
  })

  it('os endereços que já existiam continuam os mesmos', () => {
    const known = {
      '/imagens/converter': 'Converter imagem',
      '/imagens/comprimir': 'Comprimir imagem',
      '/imagens/redimensionar': 'Redimensionar imagem',
      '/imagens/girar': 'Girar e espelhar',
      '/imagens/recortar': 'Recortar imagem',
      '/imagens/colagem': 'Criar colagem',
      '/videos/editar': 'Editar vídeo',
      '/videos/recortar': 'Recortar vídeo',
      '/videos/comprimir': 'Comprimir vídeo',
      '/videos/extrair-audio': 'Extrair áudio',
      '/videos/resolucao': 'Mudar resolução',
      '/videos/converter': 'Converter vídeo',
      '/videos/gif': 'Criar GIF',
      '/documentos/pdf-para-word': 'PDF para Word',
    }
    for (const [path, title] of Object.entries(known)) expect(toolByPath(path)?.title).toBe(title)
    expect(toolByPath('/videos')).toBeUndefined()
  })

  it('Extrair áudio aparece nos vídeos e no áudio; o favicon, nas imagens e nos utilitários', () => {
    expect(ids(toolsInGroup('audio', 'convert'))).toContain('video-audio')
    expect(ids(toolsInGroup('video', 'sound'))).toContain('video-audio')
    expect(ids(toolsInGroup('utility', 'generate'))).toContain('image-favicon')
  })

  it('as mais procuradas existem', () => {
    expect(FEATURED_TOOLS.length).toBeGreaterThanOrEqual(8)
  })
})

describe('"O que fazer com este arquivo?"', () => {
  it('um vídeo: o editor é o indicado, e unir fica de fora', () => {
    expect(RECOMMENDED_TOOL.video).toBe('video-edit')
    expect(ids(toolsForOpened('video', 1))).toContain('video-edit')
    expect(ids(toolsForOpened('video', 1))).not.toContain('video-join')
  })

  it('vários vídeos ou sons: só o que trabalha com vários', () => {
    expect(ids(toolsForOpened('video', 2))).toEqual(['video-join'])
    expect(ids(toolsForOpened('audio', 2))).toContain('audio-join')
    expect(ids(toolsForOpened('audio', 2))).not.toContain('audio-trim')
  })

  it('imagens: recortar só com uma; colagem e comparar, a partir de duas', () => {
    expect(ids(toolsForOpened('image', 1))).toContain('image-crop')
    expect(ids(toolsForOpened('image', 1))).not.toContain('image-collage')
    expect(ids(toolsForOpened('image', 3))).not.toContain('image-crop')
    expect(ids(toolsForOpened('image', 2))).toEqual(expect.arrayContaining(['image-collage', 'image-compare', 'images-to-pdf']))
    expect(ids(toolsForOpened('document', 1, 'pdf'))).not.toContain('images-to-pdf')
  })

  it('PDF: as ferramentas de PDF; documento do Office: só a conversão dele', () => {
    expect(ids(toolsForOpened('document', 1, 'pdf'))).toEqual(expect.arrayContaining(['document-pdf-to-word', 'pdf-compress', 'pdf-sign']))
    expect(ids(toolsForOpened('document', 1, 'pdf'))).not.toContain('word-to-pdf')
    expect(ids(toolsForOpened('document', 1, 'docx'))).toEqual(['word-to-pdf'])
    expect(ids(toolsForOpened('document', 1, 'xlsx'))).toEqual(['excel-to-pdf'])
    expect(ids(toolsForOpened('document', 2, 'pdf'))).toContain('pdf-merge')
  })
})
