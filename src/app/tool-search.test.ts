import { describe, expect, it } from 'vitest'
import { groupHits, normalizeText, searchTools } from './tool-search'

const first = (query: string) => searchTools(query)[0]?.id
const letter = (query: string) => searchTools(query).map((tool) => normalizeText(tool.title))
const top = (query: string, count = 3) => searchTools(query).slice(0, count).map((tool) => tool.id)

describe('pesquisa de ferramentas', () => {
  it.each([
    ['transformar PDF em Word', 'document-pdf-to-word'],
    ['diminuir tamanho da foto', 'image-compress'],
    ['tirar fundo', 'image-background'],
    ['juntar dois vídeos', 'video-join'],
    ['juntar pdf', 'pdf-merge'],
    ['unir pdf', 'pdf-merge'],
    ['juntar planilhas', 'sheet-merge'],
    ['unir excel', 'sheet-merge'],
    ['linhas repetidas', 'sheet-dedupe'],
    ['remover duplicados', 'sheet-dedupe'],
    ['PDF para Excel', 'pdf-to-excel'],
    ['colocar senha no pdf', 'pdf-protect'],
    ['tirar senha do pdf', 'pdf-unlock'],
    ['heic para jpg', 'image-convert'],
    ['mp4 para mp3', 'video-audio'],
    ['wav para mp3', 'audio-convert'],
    ['qr code', 'util-qr'],
    ['assinar contrato', 'pdf-sign'],
    ['descompactar zip', 'util-unzip'],
    ['câmera lenta', 'video-speed'],
    ['esconder rosto', 'image-hide'],
    ['editar imagem', 'image-edit'],
    ['editar foto', 'image-edit'],
    ['recortar foto', 'image-crop'],
    ['girar foto', 'image-rotate-flip'],
    ['escrever na foto', 'image-text'],
    ['marca dagua na foto', 'image-watermark'],
    ['tamanho para instagram', 'image-social'],
    ['foto em pdf', 'images-to-pdf'],
    ['vídeo ao contrário', 'video-reverse'],
    ['comprmir pdf', 'pdf-compress'],
    ['cortar vídeo', 'video-cut'],
    ['tirar parte do vídeo', 'video-cut'],
    ['editar vídeo', 'video-edit'],
    ['recortar vídeo', 'video-crop'],
    ['melhorar foto', 'image-improve'],
    ['nitidez', 'image-sharpen'],
    ['foto granulada', 'image-denoise'],
    ['aumentar resolução da foto', 'image-upscale'],
    ['imagem para site', 'image-web'],
    ['tiff para jpg', 'image-convert'],
  ])('"%s" acha %s primeiro', (query, id) => {
    expect(first(query), top(query).join(', ')).toBe(id)
  })

  it('a função abre a ferramenta no lugar certo e diz em qual fica', () => {
    const [hit] = searchTools('cortar vídeo')
    expect(hit).toMatchObject({ title: 'Cortar vídeo', to: '/videos/editar?painel=edicao', place: 'Editar vídeo' })
    expect(searchTools('redimensionar imagem')[0]).toMatchObject({ to: '/imagens/editar?painel=recorte', place: 'Editar imagem' })
    expect(searchTools('otimizar para sites')[0]).toMatchObject({ to: '/imagens/comprimir?modo=sites', place: 'Comprimir imagem' })
    expect(searchTools('unir pdf')[0]).toMatchObject({ to: '/documentos/organizar?modo=unir', place: 'Organizar páginas' })
    expect(searchTools('preencher formulário')[0]).toMatchObject({ to: '/documentos/editar?painel=formulario', place: 'Editar PDF' })
    expect(searchTools('extrair quadros')[0]).toMatchObject({ to: '/videos/editar?painel=exportar&saida=quadros', place: 'Editar vídeo' })
    expect(searchTools('mudar proporção')[0]).toMatchObject({ to: '/videos/editar?painel=enquadramento&aba=proporcao', place: 'Editar vídeo' })
  })

  it('"conversão", com ou sem acento, acha as mesmas ferramentas que "converter"', () => {
    const converters = searchTools('converter').map((hit) => hit.id)
    expect(converters).toEqual(expect.arrayContaining(['pdf-convert', 'image-convert', 'video-convert', 'audio-convert']))
    for (const query of ['conversão', 'conversao', 'CONVERSÃO', 'conversões']) expect(searchTools(query).map((hit) => hit.id), query).toEqual(converters)
    expect(first('conversão de vídeo')).toBe('video-convert')
  })

  it('"conversor" também: as quatro de converter e a de unidades, que tem a palavra no nome', () => {
    expect(top('conversor', 5)).toEqual(expect.arrayContaining(['pdf-convert', 'image-convert', 'video-convert', 'audio-convert', 'util-units']))
    expect(first('conversor de unidades')).toBe('util-units')
    expect(first('conversor de áudio')).toBe('audio-convert')
  })

  it('"ferramenta" sozinha mostra ferramentas, e no meio da frase não atrapalha', () => {
    expect(searchTools('ferramenta').length).toBeGreaterThan(0)
    expect(first('ferramentas para comprimir pdf')).toBe('pdf-compress')
  })

  it('acentos, maiúsculas e plural não importam', () => {
    expect(first('VIDEOS UNIR')).toBe('video-join')
    expect(top('página número')).toContain('pdf-numbers')
  })

  it('digitando, já encontra pelo começo da palavra', () => {
    expect(top('redimen', 2)).toContain('image-resize')
  })

  it('o começo de uma palavra que tem sinônimos também acha (antes, "compri" não achava nada até terminar a palavra)', () => {
    expect(searchTools('compri').map((hit) => hit.id)).toEqual(expect.arrayContaining(['image-compress', 'video-compress', 'pdf-compress']))
    expect(top('compri pdf', 1)).toEqual(['pdf-compress'])
    expect(searchTools('recort').map((hit) => hit.id)).toContain('image-crop')
    expect(searchTools('transfo').length).toBeGreaterThan(0)
    expect(searchTools('junt').length).toBeGreaterThan(0)
  })

  it('uma letra só já traz ferramentas: primeiro os nomes que começam com ela (antes, "a" dizia "Nada encontrado")', () => {
    for (const query of ['a', 'v', 'e', 'o', 'Á']) expect(searchTools(query).length, query).toBeGreaterThan(0)
    const plain = letter('a')
    expect(plain[0]).toMatch(/^a/)
    for (const title of plain) expect(title.split(/[^a-z0-9]+/).some((word) => word.startsWith('a') && word !== 'a'), title).toBe(true)
    // Os nomes que começam com a letra vêm todos antes dos outros.
    const starts = plain.map((title) => title.startsWith('a'))
    expect(starts).toEqual(starts.toSorted((a, b) => Number(b) - Number(a)))
  })

  it('vazio ou sem sentido não traz nada', () => {
    expect(searchTools('')).toEqual([])
    expect(searchTools('de para o')).toEqual([])
    expect(searchTools('xyzxyzxyz')).toEqual([])
  })
})

describe('resultados por categoria', () => {
  it('cada grupo tem o título da categoria, na ordem do melhor resultado de cada uma', () => {
    const hits = searchTools('comprimir', 12)
    const groups = groupHits(hits)
    expect(groups.map((group) => group.id)).toEqual([...new Set(hits.map((hit) => hit.category))])
    expect(groups.find((group) => group.id === 'image')?.title).toBe('Imagens')
    expect(groups.find((group) => group.id === 'document')?.title).toBe('PDF e documentos')
    // Nada some nem se repete, e dentro de cada grupo a ordem é a da pesquisa.
    expect(groups.flatMap((group) => group.hits).toSorted((a, b) => hits.indexOf(a) - hits.indexOf(b))).toEqual(hits)
    for (const group of groups) {
      expect(group.hits.every((hit) => hit.category === group.id)).toBe(true)
      expect(group.hits.map((hit) => hits.indexOf(hit))).toEqual(group.hits.map((hit) => hits.indexOf(hit)).toSorted((a, b) => a - b))
    }
  })

  it('as funções levam a categoria da ferramenta em que ficam', () => {
    const feature = searchTools('juntar pdf').find((hit) => hit.feature)
    expect(feature?.category).toBe('document')
  })

  it('sem resultados, sem grupos', () => {
    expect(groupHits([])).toEqual([])
  })
})
