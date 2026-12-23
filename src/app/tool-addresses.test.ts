import { describe, expect, it } from 'vitest'
import { EXPORT_PANEL, HOMES } from './catalog/homes'
import { LEGACY_TOOLS } from './catalog/legacy'
import type { ToolEntry } from './catalog/types'
import { ALL_TOOLS, toolById } from './tool-catalog'
import { currentTool, featurePath, legacyRedirects, redirectTarget } from './tool-addresses'

/** Quantas ferramentas de antes cada uma reúne (docs/plano-reestruturacao.md, seção 2). O Transcrever áudio e as duas de planilhas são novas. */
const PLANNED: Record<string, number> = {
  'image-edit': 9,
  'image-convert': 1,
  'image-compress': 2,
  'image-improve': 2,
  'image-background': 1,
  'image-collage': 1,
  'video-edit': 16,
  'video-convert': 2,
  'video-compress': 3,
  'video-gif': 1,
  'pdf-edit': 5,
  'pdf-convert': 8,
  'pdf-organize': 6,
  'pdf-compress': 1,
  'pdf-sign': 1,
  'pdf-protect': 2,
  'pdf-ocr': 5,
  'audio-edit': 7,
  'audio-convert': 1,
  'audio-compress': 1,
  'audio-record': 1,
  'audio-transcribe': 0,
  'util-qr': 1,
  'util-barcode': 1,
  'util-password': 1,
  'util-units': 1,
  'util-file-info': 1,
  'util-zip': 2,
  'image-colors': 1,
  'image-favicon': 1,
  'image-compare': 1,
  'pdf-repair': 1,
  'sheet-merge': 0,
  'sheet-dedupe': 0,
}

/** Os Metadados de fotos e de PDF: a ferramenta que os reuniu saiu do site a pedido do usuário (15/12/2026). */
const REMOVED = new Set(['image-metadata', 'pdf-metadata'])

/** Sem o Cortar trecho, que já era o Editar vídeo antes da reestruturação. */
const BEFORE = LEGACY_TOOLS.filter((tool) => tool.id !== 'video-cut')

/** O catálogo como fica no fim: só as 34. */
const FINAL: readonly ToolEntry[] = HOMES.map((home) => {
  const today = ALL_TOOLS.find((tool) => tool.id === home.id)
  return today ?? { ...toolById('video-edit'), id: home.id, title: home.title, to: `/nova/${home.id}` }
})

describe('as 89 ferramentas de antes', () => {
  it('são 89 (e o antigo Cortar trecho), sem repetir', () => {
    expect(BEFORE).toHaveLength(89)
    expect(new Set(LEGACY_TOOLS.map((tool) => tool.id)).size).toBe(90)
    expect(new Set(LEGACY_TOOLS.map((tool) => tool.path)).size).toBe(90)
  })

  it('continuam em uma lista só, com a conta do plano, mais o Transcrever áudio, que é novo (o Metadados saiu a pedido, em 15/12/2026)', () => {
    expect(HOMES).toHaveLength(34)
    expect(Object.fromEntries(HOMES.map((home) => [home.id, BEFORE.filter((tool) => tool.home === home.id).length]))).toEqual(PLANNED)
  })

  it('cada uma chega lá: o endereço é de uma ferramenta de hoje ou redireciona para uma', () => {
    const pages = new Map(ALL_TOOLS.map((tool) => [tool.to, tool.id]))
    const redirects = new Map(legacyRedirects().map(({ from, to }) => [from, to]))
    for (const { id, path } of LEGACY_TOOLS) {
      if (REMOVED.has(id)) continue
      const target = redirects.get(path)?.split('?')[0] ?? path
      expect(pages.has(target), `${id}: ${path}`).toBe(true)
      // Enquanto existe, o endereço continua sendo dela.
      if (ALL_TOOLS.some((tool) => tool.id === id)) expect(pages.get(path), id).toBe(id)
    }
  })

  it('o painel de destino existe no editor', () => {
    for (const { id, home, query } of LEGACY_TOOLS) {
      const panel = new URLSearchParams(query).get('painel')
      const panels = HOMES.find((item) => item.id === home)?.panels?.map((item) => item.id) ?? []
      if (panel === null) expect(panels.length === 0 || home === id, id).toBe(true)
      // Numerar e Marca-d’água abrem o Editar PDF só com o painel delas.
      else expect([...panels, EXPORT_PANEL, ...(home === 'pdf-edit' ? ['numerar', 'marca-dagua'] : [])], id).toContain(panel)
    }
  })

  it('a que sai do catálogo vira função da ferramenta em que entrou, com o mesmo destino', () => {
    for (const { id, home, query } of LEGACY_TOOLS) {
      if (ALL_TOOLS.some((tool) => tool.id === id) || REMOVED.has(id)) continue
      expect(toolById(home).features?.find((feature) => feature.id === id)?.query, id).toBe(query)
    }
  })
})

describe('endereços antigos', () => {
  it('os que já entraram em outra ferramenta abrem o grupo certo dela', () => {
    expect(Object.fromEntries(legacyRedirects().map(({ from, to }) => [from, to]))).toEqual({
      '/imagens/recortar': '/imagens/editar?painel=recorte',
      '/imagens/redimensionar': '/imagens/editar?painel=recorte',
      '/imagens/girar': '/imagens/editar?painel=recorte',
      '/imagens/redes-sociais': '/imagens/editar?painel=recorte',
      '/imagens/ajustar': '/imagens/editar?painel=ajustes',
      '/imagens/texto': '/imagens/editar?painel=texto',
      '/imagens/marca-dagua': '/imagens/editar?painel=texto',
      '/imagens/bordas': '/imagens/editar?painel=bordas',
      '/imagens/ocultar': '/imagens/editar?painel=privacidade',
      '/imagens/otimizar-web': '/imagens/comprimir?modo=sites',
      '/imagens/ampliar': '/imagens/melhorar?modo=ampliar',
      '/imagens/nitidez': '/imagens/melhorar?modo=nitidez',
      '/videos/cortar': '/videos/editar?painel=edicao',
      '/videos/dividir': '/videos/editar?painel=edicao',
      '/videos/ao-contrario': '/videos/editar?painel=edicao',
      '/videos/congelar': '/videos/editar?painel=edicao',
      '/videos/velocidade': '/videos/editar?painel=velocidade',
      '/videos/remover-audio': '/videos/editar?painel=audio',
      '/videos/trocar-audio': '/videos/editar?painel=audio',
      '/videos/silenciar': '/videos/editar?painel=audio',
      '/videos/unir': '/videos/editar?painel=edicao',
      '/videos/marca-dagua': '/videos/editar?painel=texto',
      '/videos/legendas': '/videos/editar?painel=texto',
      '/videos/recortar': '/videos/editar?painel=enquadramento',
      '/videos/proporcao': '/videos/editar?painel=enquadramento&aba=proporcao',
      '/videos/girar': '/videos/editar?painel=enquadramento',
      '/videos/quadros': '/videos/editar?painel=exportar&saida=quadros',
      '/videos/miniatura': '/videos/editar?painel=exportar&saida=capa',
      '/videos/extrair-audio': '/videos/converter?saida=som',
      '/videos/resolucao': '/videos/comprimir?modo=resolucao',
      '/videos/fps': '/videos/comprimir?modo=avancado',
      '/audio/cortar': '/audio/editar?painel=cortes',
      '/audio/juntar': '/audio/editar?painel=cortes',
      '/audio/dividir': '/audio/editar?painel=cortes',
      '/audio/volume': '/audio/editar?painel=volume',
      '/audio/velocidade': '/audio/editar?painel=velocidade',
      '/audio/remover-silencio': '/audio/editar?painel=limpeza',
      '/audio/reduzir-ruido': '/audio/editar?painel=limpeza',
      '/documentos/formulario': '/documentos/editar?painel=formulario',
      '/documentos/numerar': '/documentos/editar?painel=numerar',
      '/documentos/cabecalho-rodape': '/documentos/editar?painel=todas-as-paginas',
      '/documentos/marca-dagua': '/documentos/editar?painel=marca-dagua',
      '/documentos/unir': '/documentos/organizar?modo=unir',
      '/documentos/dividir': '/documentos/organizar?modo=dividir',
      '/documentos/extrair-paginas': '/documentos/organizar?modo=extrair',
      '/documentos/excluir-paginas': '/documentos/organizar?modo=excluir',
      '/documentos/girar': '/documentos/organizar?modo=girar',
      '/documentos/pdf-para-word': '/documentos/converter?para=word',
      '/documentos/pdf-para-excel': '/documentos/converter?para=excel',
      '/documentos/pdf-para-powerpoint': '/documentos/converter?para=powerpoint',
      '/documentos/pdf-para-imagem': '/documentos/converter?para=imagem',
      '/documentos/word-para-pdf': '/documentos/converter?de=word',
      '/documentos/excel-para-pdf': '/documentos/converter?de=excel',
      '/documentos/powerpoint-para-pdf': '/documentos/converter?de=powerpoint',
      '/documentos/imagens-para-pdf': '/documentos/converter?de=imagens',
      '/documentos/desbloquear': '/documentos/proteger?modo=desbloquear',
      '/documentos/escaneado-para-word': '/documentos/ocr?modo=word',
      '/documentos/extrair-texto': '/documentos/ocr?modo=texto',
      '/documentos/extrair-imagens': '/documentos/ocr?modo=imagens',
      '/documentos/extrair-tabelas': '/documentos/ocr?modo=tabelas',
      '/utilitarios/extrair': '/utilitarios/compactar?modo=extrair',
    })
  })

  it('no fim, todos os que mudam de lugar redirecionam', () => {
    const redirects = legacyRedirects(FINAL)
    expect(redirects).toHaveLength(LEGACY_TOOLS.filter((tool) => tool.home !== tool.id && !REMOVED.has(tool.id)).length)
    const to = new Map(redirects.map((item) => [item.from, item.to]))
    expect(to.get('/videos/legendas')).toBe('/videos/editar?painel=texto')
    expect(to.get('/documentos/unir')).toBe('/documentos/organizar?modo=unir')
    expect(to.has('/imagens/converter')).toBe(false)
  })

  it('os da ferramenta que saiu do site não redirecionam: levam à página não encontrada', () => {
    const from = new Set(legacyRedirects(FINAL).map((item) => item.from))
    expect(from.has('/imagens/metadados')).toBe(false)
    expect(from.has('/documentos/metadados')).toBe(false)
    expect(currentTool('image-metadata')).toBeUndefined()
  })

  it('sem a ferramenta nova pronta, o endereço antigo não redireciona para lugar nenhum', () => {
    const redirects = legacyRedirects(FINAL.filter((tool) => tool.id !== 'image-edit'))
    expect(redirects.some((item) => item.from === '/imagens/texto')).toBe(false)
  })

  it('o que o endereço trazia vai junto, e o painel do destino prevalece', () => {
    expect(redirectTarget('/imagens/editar?painel=texto', '', '')).toEqual({ pathname: '/imagens/editar', search: '?painel=texto', hash: '' })
    expect(redirectTarget('/videos/comprimir', '?destino=whatsapp', '#opcoes')).toEqual({ pathname: '/videos/comprimir', search: '?destino=whatsapp', hash: '#opcoes' })
    expect(redirectTarget('/videos/editar?painel=edicao', '?painel=texto&origem=inicio', '')).toEqual({ pathname: '/videos/editar', search: '?painel=edicao&origem=inicio', hash: '' })
    expect(redirectTarget('/imagens/converter', '', '')).toEqual({ pathname: '/imagens/converter', search: '', hash: '' })
    // O atalho "Vídeo para MP3" abria o Extrair áudio com ?formato=mp3: o pedido segue para a saída "Apenas áudio".
    expect(redirectTarget('/videos/converter?saida=som', '?formato=mp3', '')).toEqual({ pathname: '/videos/converter', search: '?formato=mp3&saida=som', hash: '' })
    expect(redirectTarget('/videos/comprimir?modo=resolucao', '?destino=whatsapp', '')).toEqual({ pathname: '/videos/comprimir', search: '?destino=whatsapp&modo=resolucao', hash: '' })
  })
})

describe('funções e recentes', () => {
  it('o endereço da função abre a ferramenta no lugar certo', () => {
    const tool = toolById('video-edit')
    const [cut] = tool.features ?? []
    expect(cut && featurePath(tool, cut)).toBe('/videos/editar?painel=edicao')
  })

  it('recente de uma ferramenta que entrou em outra passa a ser a outra', () => {
    expect(currentTool('video-edit')?.id).toBe('video-edit')
    expect(currentTool('video-cut')?.id).toBe('video-edit')
    expect(currentTool('image-text', FINAL)?.id).toBe('image-edit')
    expect(currentTool('nunca-existiu')).toBeUndefined()
  })
})
