import { describe, expect, it } from 'vitest'
import { ALL_TOOLS, CATEGORIES, toolById, toolsForOpened, type Category } from './tool-catalog'
import { groupTools, homeOf, pageSections, toolsOnPage } from './tool-sections'

const ids = (tools: readonly { id: string }[]) => tools.map((tool) => tool.id)
const titles = (sections: readonly { title: string }[]) => sections.map((section) => section.title)
const inSection = (category: Category, title: string) => ids(pageSections(category).find((item) => item.title === title)?.tools ?? [])

describe('seções das páginas de categoria', () => {
  it('toda ferramenta está na página da categoria dela, uma vez só', () => {
    for (const category of CATEGORIES) {
      const shown = ids(pageSections(category.id).flatMap((item) => item.tools))
      expect(new Set(shown).size, category.id).toBe(shown.length)
      expect(shown.toSorted(), category.id).toEqual(ids(toolsOnPage(category.id)).toSorted())
      for (const tool of ALL_TOOLS.filter((item) => item.media === category.id)) expect(shown, tool.id).toContain(tool.id)
    }
  })

  it('nenhuma seção vazia nem repetida, e as principais abrem a página', () => {
    for (const category of CATEGORIES) {
      const sections = pageSections(category.id)
      expect(sections[0]?.title, category.id).toBe('Principais')
      for (const item of sections) expect(item.tools.length, item.id).toBeGreaterThan(0)
      expect(new Set(ids(sections)).size).toBe(sections.length)
    }
  })

  it('as principais na ordem do plano; as outras, pelo editor em que vão entrar', () => {
    expect(titles(pageSections('image'))).toEqual(['Principais', 'Mais ferramentas'])
    expect(inSection('image', 'Principais')).toEqual(['image-edit', 'image-convert', 'image-compress', 'image-improve', 'image-background', 'image-collage'])
    expect(inSection('video', 'Principais')).toEqual(['video-edit', 'video-convert', 'video-compress', 'video-gif'])
    // Dividir, velocidade, ao contrário, congelar e o som já entraram no Editar vídeo; ficam as da parte 3.
    expect(inSection('video', 'Editar vídeo')).toHaveLength(8)
    // Mudar resolução, FPS e bitrate e Extrair áudio já entraram no Comprimir e no Converter: não há mais outros grupos.
    expect(titles(pageSections('video'))).toEqual(['Principais', 'Editar vídeo'])
    expect(titles(pageSections('document'))).toEqual(['Principais', 'Mais ferramentas'])
    expect(inSection('document', 'Principais')).toEqual(['pdf-edit', 'pdf-convert', 'pdf-organize', 'pdf-compress', 'pdf-sign', 'pdf-protect', 'pdf-ocr'])
    expect(titles(pageSections('audio'))).toEqual(['Principais', 'Mais ferramentas'])
    expect(inSection('audio', 'Principais')).toEqual(['audio-edit', 'audio-convert', 'audio-compress', 'audio-record'])
  })

  it('uma seção com título próprio tem mais de uma ferramenta: as sozinhas ficam juntas', () => {
    for (const category of CATEGORIES) {
      for (const item of pageSections(category.id)) {
        if (!['principais', 'mais'].includes(item.id)) expect(item.tools.length, item.id).toBeGreaterThan(1)
      }
    }
    expect(inSection('document', 'Mais ferramentas')).toContain('pdf-repair')
  })

  it('as que aparecem em mais de uma página ficam no pé da outra', () => {
    expect(inSection('audio', 'Mais ferramentas')).toEqual(['video-audio'])
    expect(inSection('image', 'Mais ferramentas')).toEqual(expect.arrayContaining(['image-colors', 'image-favicon', 'image-metadata', 'image-compare', 'images-to-pdf', 'pdf-to-image']))
    expect(inSection('document', 'Mais ferramentas').toSorted()).toEqual(['pdf-metadata', 'pdf-repair'])
    expect(inSection('utility', 'Principais')).toEqual(expect.arrayContaining(['image-colors', 'image-favicon', 'image-compare', 'pdf-repair']))
    expect(inSection('utility', 'Metadados').toSorted()).toEqual(['image-metadata', 'pdf-metadata'])
  })

  it('quando as funções entram nos editores, a página fica só com as principais', () => {
    const ready = toolsOnPage('video').filter((tool) => homeOf(tool).id === tool.id)
    expect(titles(groupTools(ready, 'video'))).toEqual(['Principais'])
  })

  it('ferramenta fora da nova estrutura é erro, para não sumir das páginas', () => {
    expect(homeOf(toolById('video-rotate')).id).toBe('video-edit')
    expect(() => homeOf({ id: 'ferramenta-nova' })).toThrow('ferramenta-nova')
  })

  it('valem também para as opções de um arquivo aberto', () => {
    expect(titles(groupTools(toolsForOpened('image', 1), 'image'))).toEqual(['Principais', 'Mais ferramentas'])
  })
})
