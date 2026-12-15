import { describe, expect, it } from 'vitest'
import { ALL_TOOLS, CATEGORIES, toolsForOpened, type Category } from './tool-catalog'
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
      expect(sections[0]?.main, category.id).toBe(true)
      // Utilitários separa as principais em grupos; as outras páginas têm um "Principais" só.
      if (category.id !== 'utility') expect(sections[0]?.title, category.id).toBe('Principais')
      for (const item of sections) expect(item.tools.length, item.id).toBeGreaterThan(0)
      expect(new Set(ids(sections)).size).toBe(sections.length)
    }
  })

  it('as principais na ordem do plano; as outras, pelo editor em que vão entrar', () => {
    expect(titles(pageSections('image'))).toEqual(['Principais', 'Mais ferramentas'])
    expect(inSection('image', 'Principais')).toEqual(['image-edit', 'image-convert', 'image-compress', 'image-improve', 'image-background', 'image-collage'])
    expect(inSection('video', 'Principais')).toEqual(['video-edit', 'video-convert', 'video-compress', 'video-gif'])
    // Todas as outras de vídeo já entraram no Editar vídeo, no Comprimir e no Converter: não há mais outros grupos.
    expect(titles(pageSections('video'))).toEqual(['Principais'])
    expect(titles(pageSections('document'))).toEqual(['Principais', 'Converter PDF', 'Mais ferramentas'])
    expect(inSection('document', 'Principais')).toEqual(['pdf-edit', 'pdf-convert', 'pdf-organize', 'pdf-compress', 'pdf-sign', 'pdf-protect', 'pdf-ocr'])
    expect(titles(pageSections('audio'))).toEqual(['Principais', 'Mais ferramentas'])
    expect(inSection('audio', 'Principais')).toEqual(['audio-edit', 'audio-convert', 'audio-compress', 'audio-record', 'audio-transcribe'])
  })

  it('uma seção com título próprio tem mais de uma ferramenta: as sozinhas ficam juntas', () => {
    for (const category of CATEGORIES) {
      for (const item of pageSections(category.id)) {
        if (!item.main && item.id !== 'mais') expect(item.tools.length, item.id).toBeGreaterThan(1)
      }
    }
    expect(inSection('document', 'Mais ferramentas')).toContain('pdf-repair')
  })

  it('as que aparecem em mais de uma página ficam no pé da outra', () => {
    expect(inSection('audio', 'Mais ferramentas')).toEqual(['video-audio'])
    expect(inSection('image', 'Mais ferramentas')).toEqual(expect.arrayContaining(['image-colors', 'image-favicon', 'image-compare']))
    // PDF para imagem e Imagens para PDF ficam só no PDF e documentos (pedido do usuário, 15/12/2026).
    expect(inSection('image', 'Mais ferramentas')).not.toContain('pdf-to-image')
    expect(inSection('image', 'Mais ferramentas')).not.toContain('images-to-pdf')
    expect(inSection('document', 'Converter PDF').toSorted()).toEqual(['images-to-pdf', 'pdf-to-image'])
    expect(inSection('document', 'Mais ferramentas')).toEqual(['pdf-repair'])
    // Os utilitários ficaram só com as 11 do plano, sem funções de outras páginas.
    // Em três grupos, para as 11 não ficarem todas num "Principais" só.
    expect(titles(pageSections('utility'))).toEqual(['Gerar e calcular', 'Arquivos', 'Imagens'])
    expect(pageSections('utility').every((section) => section.main)).toBe(true)
    expect(inSection('utility', 'Gerar e calcular')).toEqual(['util-qr', 'util-barcode', 'util-password', 'util-units'])
    expect(inSection('utility', 'Arquivos')).toEqual(['util-file-info', 'util-zip', 'pdf-repair'])
    expect(inSection('utility', 'Imagens')).toEqual(['image-colors', 'image-favicon', 'image-compare'])
  })

  it('quando as funções entram nos editores, a página fica só com as principais', () => {
    const ready = toolsOnPage('video').filter((tool) => homeOf(tool).id === tool.id)
    expect(titles(groupTools(ready, 'video'))).toEqual(['Principais'])
  })

  it('ferramenta fora da nova estrutura é erro, para não sumir das páginas', () => {
    expect(homeOf({ id: 'video-rotate' }).id).toBe('video-edit')
    expect(() => homeOf({ id: 'ferramenta-nova' })).toThrow('ferramenta-nova')
  })

  it('valem também para as opções de um arquivo aberto', () => {
    expect(titles(groupTools(toolsForOpened('image', 1), 'image'))).toEqual(['Principais', 'Mais ferramentas'])
  })
})
