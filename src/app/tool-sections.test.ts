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
    expect(titles(pageSections('image'))).toEqual(['Principais'])
    expect(inSection('image', 'Principais')).toEqual(['image-edit', 'image-convert', 'image-compress', 'image-improve', 'image-background', 'image-collage', 'image-colors', 'image-favicon', 'image-compare'])
    expect(inSection('video', 'Principais')).toEqual(['video-edit', 'video-convert', 'video-compress', 'video-gif'])
    // Todas as outras de vídeo já entraram no Editar vídeo, no Comprimir e no Converter: não há mais outros grupos.
    expect(titles(pageSections('video'))).toEqual(['Principais'])
    expect(titles(pageSections('document'))).toEqual(['Principais', 'Planilhas', 'PDF', 'Converter PDF'])
    expect(inSection('document', 'Principais')).toEqual(['pdf-edit', 'pdf-convert', 'pdf-compress', 'pdf-sign', 'pdf-protect', 'pdf-ocr', 'pdf-repair'])
    expect(titles(pageSections('audio'))).toEqual(['Principais', 'Mais ferramentas'])
    expect(inSection('audio', 'Principais')).toEqual(['audio-edit', 'audio-convert', 'audio-compress', 'audio-record', 'audio-transcribe'])
  })

  it('PDF e documentos tem os grupos Planilhas e PDF, na ordem pedida (pedido do usuário, 22/12/2026)', () => {
    const named = pageSections('document').filter((item) => item.named)
    expect(named.map((item) => [item.title, item.tools.map((tool) => tool.title)])).toEqual([
      ['Planilhas', ['Juntar planilhas', 'Remover linhas duplicadas']],
      ['PDF', ['Juntar PDF', 'Dividir PDF', 'Girar PDF', 'Organizar páginas', 'Extrair páginas', 'Adicionar marca-d’água', 'Numerar páginas']],
    ])
  })

  it('uma seção com título próprio tem mais de uma ferramenta: as sozinhas ficam juntas', () => {
    for (const category of CATEGORIES) {
      for (const item of pageSections(category.id)) {
        if (!item.main && item.id !== 'mais') expect(item.tools.length, item.id).toBeGreaterThan(1)
      }
    }
  })

  it('as que aparecem em mais de uma página ficam no pé da outra', () => {
    expect(inSection('audio', 'Mais ferramentas')).toEqual(['video-audio'])
    // PDF para imagem e Imagens para PDF ficam só no PDF e documentos (pedido do usuário, 15/12/2026).
    expect(toolsOnPage('image').map((tool) => tool.id)).not.toContain('pdf-to-image')
    expect(toolsOnPage('image').map((tool) => tool.id)).not.toContain('images-to-pdf')
    expect(inSection('document', 'Converter PDF').slice(-2)).toEqual(['pdf-to-image', 'images-to-pdf'])
    // Os utilitários não levam ferramentas de outras páginas. Em dois grupos, para não ficarem todos em um "Principais" só.
    expect(titles(pageSections('utility'))).toEqual(['Gerar e calcular', 'Arquivos'])
    expect(pageSections('utility').every((section) => section.main)).toBe(true)
    expect(inSection('utility', 'Gerar e calcular')).toEqual(['util-qr', 'util-barcode', 'util-password', 'util-units'])
    expect(inSection('utility', 'Arquivos')).toEqual(['util-file-info', 'util-zip'])
  })

  it('as conversões do PDF em pares por programa, a ida e a volta lado a lado (pedido do usuário, 22/12/2026)', () => {
    const section = pageSections('document').find((item) => item.title === 'Converter PDF')
    expect(section?.groups?.map((group) => [group.title, ids(group.tools)])).toEqual([
      ['Word', ['document-pdf-to-word', 'word-to-pdf']],
      ['Excel', ['pdf-to-excel', 'excel-to-pdf']],
      ['PowerPoint', ['pdf-to-powerpoint', 'powerpoint-to-pdf']],
      ['Imagens', ['pdf-to-image', 'images-to-pdf']],
    ])
    // No Início do celular, quatro por linha: os pares não se separam.
    const onPhone = ids(section?.tools ?? [])
    for (const { tools } of section?.groups ?? []) expect(onPhone.indexOf(tools[0]?.id ?? '') % 2).toBe(0)
    // As outras seções não têm subgrupos.
    for (const category of CATEGORIES) for (const item of pageSections(category.id)) if (item !== section && item.title !== 'Converter PDF') expect(item.groups, item.id).toBeUndefined()
  })

  it('cada ferramenta aparece em uma categoria só (pedido do usuário, 19/12/2026)', () => {
    const shown = CATEGORIES.flatMap((category) => toolsOnPage(category.id).map((tool) => tool.id))
    expect(shown.filter((id, index) => shown.indexOf(id) !== index)).toEqual([])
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
