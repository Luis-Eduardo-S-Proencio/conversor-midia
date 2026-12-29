/**
 * Os painéis do Editar vídeo no celular. Os seis primeiros são os grupos do computador, com os mesmos identificadores: um
 * endereço com `?painel=` abre o grupo inteiro. Os outros são uma coisa só cada um, abertos pelos botões da tela.
 */
export const PHONE_PANELS = [
  { id: 'edicao', title: 'Edição' },
  { id: 'velocidade', title: 'Velocidade' },
  { id: 'audio', title: 'Áudio' },
  { id: 'texto', title: 'Texto' },
  { id: 'efeitos', title: 'Filtros' },
  { id: 'enquadramento', title: 'Enquadramento' },

  { id: 'cortar', title: 'Cortar o vídeo' },
  { id: 'musica', title: 'Colocar música' },
  { id: 'ordem', title: 'Ordem dos vídeos' },
  { id: 'formato', title: 'Formato do vídeo' },
  { id: 'mais', title: 'Mais opções' },

  { id: 'reverso', title: 'Ao contrário' },
  { id: 'arquivos', title: 'Dividir em arquivos' },
  { id: 'videos', title: 'Vídeos' },
  { id: 'imagens', title: 'Imagens' },
  { id: 'legendas', title: 'Legendas' },
  { id: 'marca', title: 'Marca d’água' },
  { id: 'zoom', title: 'Zoom' },
  { id: 'recortar', title: 'Girar e recortar' },

  { id: 'parte-velocidade', title: 'Velocidade desta parte' },
  { id: 'parte-tempo', title: 'Tempo parado' },
  { id: 'musica-volume', title: 'Volume' },
  { id: 'musica-tempo', title: 'Quando toca' },

  { id: 'texto-escrever', title: 'Escrever' },
  { id: 'texto-estilo', title: 'Estilo' },
  { id: 'texto-fonte', title: 'Fonte' },
  { id: 'texto-cor', title: 'Cor' },
  { id: 'texto-lugar', title: 'Lugar' },
  { id: 'texto-tempo', title: 'Tempo' },
] as const

export type PhonePanelId = (typeof PHONE_PANELS)[number]['id']

/** As abas do texto escolhido, na ordem em que aparecem. */
export const TEXT_TABS = PHONE_PANELS.filter(({ id }) => id.startsWith('texto-'))

/** O que precisa estar escolhido para o painel ter o que mostrar. */
export function panelNeeds(id: string): 'text' | 'music' | 'video' | null {
  if (id.startsWith('texto-')) return 'text'
  if (id.startsWith('musica-')) return 'music'
  return id.startsWith('parte-') ? 'video' : null
}
