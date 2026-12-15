/* O endereço que cada ferramenta tinha antes da reestruturação e para onde ela vai. */

export interface LegacyTool {
  id: string
  /** Endereço de antes: links salvos, favoritos e recentes continuam valendo para sempre. */
  path: string
  /** Em qual das ferramentas de hoje (HOMES) ela fica. Os Metadados iam para o `util-metadata`, que saiu do site a pedido do usuário (15/12/2026): os endereços deles levam à página não encontrada. */
  home: string
  /** O que o endereço novo leva para abrir no lugar certo. Sem isso, é a própria ferramenta. */
  query?: string
}

const stays = (id: string, path: string): LegacyTool => ({ id, path, home: id })
const moves = (id: string, path: string, home: string, query: string): LegacyTool => ({ id, path, home, query })

/**
 * Lista fechada: não muda quando uma ferramenta sai do catálogo. Enquanto a ferramenta antiga existe, o endereço
 * é dela; quando a função equivalente fica pronta, a ferramenta sai do catálogo e o endereço passa a redirecionar.
 * São as 89 da reestruturação e o "Cortar trecho", que já tinha virado o Editar vídeo.
 */
export const LEGACY_TOOLS: readonly LegacyTool[] = [
  moves('image-crop', '/imagens/recortar', 'image-edit', 'painel=recorte'),
  moves('image-resize', '/imagens/redimensionar', 'image-edit', 'painel=recorte'),
  moves('image-rotate-flip', '/imagens/girar', 'image-edit', 'painel=recorte'),
  moves('image-social', '/imagens/redes-sociais', 'image-edit', 'painel=recorte'),
  moves('image-adjust', '/imagens/ajustar', 'image-edit', 'painel=ajustes'),
  moves('image-text', '/imagens/texto', 'image-edit', 'painel=texto'),
  moves('image-watermark', '/imagens/marca-dagua', 'image-edit', 'painel=texto'),
  moves('image-border', '/imagens/bordas', 'image-edit', 'painel=bordas'),
  moves('image-hide', '/imagens/ocultar', 'image-edit', 'painel=privacidade'),
  stays('image-convert', '/imagens/converter'),
  stays('image-compress', '/imagens/comprimir'),
  moves('image-web', '/imagens/otimizar-web', 'image-compress', 'modo=sites'),
  moves('image-upscale', '/imagens/ampliar', 'image-improve', 'modo=ampliar'),
  moves('image-sharpen', '/imagens/nitidez', 'image-improve', 'modo=nitidez'),
  stays('image-background', '/imagens/remover-fundo'),
  stays('image-collage', '/imagens/colagem'),
  stays('image-colors', '/imagens/cores'),
  stays('image-favicon', '/imagens/favicon'),
  moves('image-metadata', '/imagens/metadados', 'util-metadata', 'tipo=imagem'),
  stays('image-compare', '/imagens/comparar'),

  stays('video-edit', '/videos/editar'),
  moves('video-cut', '/videos/cortar', 'video-edit', 'painel=edicao'),
  moves('video-split', '/videos/dividir', 'video-edit', 'painel=edicao'),
  moves('video-join', '/videos/unir', 'video-edit', 'painel=edicao'),
  moves('video-reverse', '/videos/ao-contrario', 'video-edit', 'painel=edicao'),
  moves('video-freeze', '/videos/congelar', 'video-edit', 'painel=edicao'),
  moves('video-speed', '/videos/velocidade', 'video-edit', 'painel=velocidade'),
  moves('video-mute', '/videos/remover-audio', 'video-edit', 'painel=audio'),
  moves('video-add-audio', '/videos/trocar-audio', 'video-edit', 'painel=audio'),
  moves('video-silence', '/videos/silenciar', 'video-edit', 'painel=audio'),
  moves('video-watermark', '/videos/marca-dagua', 'video-edit', 'painel=texto'),
  moves('video-subtitles', '/videos/legendas', 'video-edit', 'painel=texto'),
  moves('video-crop', '/videos/recortar', 'video-edit', 'painel=enquadramento'),
  moves('video-aspect', '/videos/proporcao', 'video-edit', 'painel=enquadramento&aba=proporcao'),
  moves('video-rotate', '/videos/girar', 'video-edit', 'painel=enquadramento'),
  moves('video-frames', '/videos/quadros', 'video-edit', 'painel=exportar&saida=quadros'),
  moves('video-thumbnail', '/videos/miniatura', 'video-edit', 'painel=exportar&saida=capa'),
  stays('video-convert', '/videos/converter'),
  moves('video-audio', '/videos/extrair-audio', 'video-convert', 'saida=som'),
  stays('video-compress', '/videos/comprimir'),
  moves('video-resize', '/videos/resolucao', 'video-compress', 'modo=resolucao'),
  moves('video-bitrate', '/videos/fps', 'video-compress', 'modo=avancado'),
  stays('video-gif', '/videos/gif'),

  stays('pdf-edit', '/documentos/editar'),
  moves('pdf-form', '/documentos/formulario', 'pdf-edit', 'painel=formulario'),
  moves('pdf-numbers', '/documentos/numerar', 'pdf-edit', 'painel=todas-as-paginas'),
  moves('pdf-header', '/documentos/cabecalho-rodape', 'pdf-edit', 'painel=todas-as-paginas'),
  moves('pdf-watermark', '/documentos/marca-dagua', 'pdf-edit', 'painel=todas-as-paginas'),
  moves('document-pdf-to-word', '/documentos/pdf-para-word', 'pdf-convert', 'para=word'),
  moves('pdf-to-excel', '/documentos/pdf-para-excel', 'pdf-convert', 'para=excel'),
  moves('pdf-to-powerpoint', '/documentos/pdf-para-powerpoint', 'pdf-convert', 'para=powerpoint'),
  moves('pdf-to-image', '/documentos/pdf-para-imagem', 'pdf-convert', 'para=imagem'),
  moves('word-to-pdf', '/documentos/word-para-pdf', 'pdf-convert', 'de=word'),
  moves('excel-to-pdf', '/documentos/excel-para-pdf', 'pdf-convert', 'de=excel'),
  moves('powerpoint-to-pdf', '/documentos/powerpoint-para-pdf', 'pdf-convert', 'de=powerpoint'),
  moves('images-to-pdf', '/documentos/imagens-para-pdf', 'pdf-convert', 'de=imagens'),
  stays('pdf-organize', '/documentos/organizar'),
  moves('pdf-merge', '/documentos/unir', 'pdf-organize', 'modo=unir'),
  moves('pdf-split', '/documentos/dividir', 'pdf-organize', 'modo=dividir'),
  moves('pdf-extract-pages', '/documentos/extrair-paginas', 'pdf-organize', 'modo=extrair'),
  moves('pdf-delete-pages', '/documentos/excluir-paginas', 'pdf-organize', 'modo=excluir'),
  moves('pdf-rotate', '/documentos/girar', 'pdf-organize', 'modo=girar'),
  stays('pdf-compress', '/documentos/comprimir'),
  stays('pdf-sign', '/documentos/assinar'),
  stays('pdf-protect', '/documentos/proteger'),
  moves('pdf-unlock', '/documentos/desbloquear', 'pdf-protect', 'modo=desbloquear'),
  stays('pdf-ocr', '/documentos/ocr'),
  moves('pdf-scan-to-word', '/documentos/escaneado-para-word', 'pdf-ocr', 'modo=word'),
  moves('pdf-text', '/documentos/extrair-texto', 'pdf-ocr', 'modo=texto'),
  moves('pdf-images', '/documentos/extrair-imagens', 'pdf-ocr', 'modo=imagens'),
  moves('pdf-tables', '/documentos/extrair-tabelas', 'pdf-ocr', 'modo=tabelas'),
  moves('pdf-metadata', '/documentos/metadados', 'util-metadata', 'tipo=pdf'),
  stays('pdf-repair', '/documentos/reparar'),

  moves('audio-trim', '/audio/cortar', 'audio-edit', 'painel=cortes'),
  moves('audio-join', '/audio/juntar', 'audio-edit', 'painel=cortes'),
  moves('audio-split', '/audio/dividir', 'audio-edit', 'painel=cortes'),
  moves('audio-volume', '/audio/volume', 'audio-edit', 'painel=volume'),
  moves('audio-speed', '/audio/velocidade', 'audio-edit', 'painel=velocidade'),
  moves('audio-silence', '/audio/remover-silencio', 'audio-edit', 'painel=limpeza'),
  moves('audio-denoise', '/audio/reduzir-ruido', 'audio-edit', 'painel=limpeza'),
  stays('audio-convert', '/audio/converter'),
  stays('audio-compress', '/audio/comprimir'),
  stays('audio-record', '/audio/gravar'),

  stays('util-qr', '/utilitarios/qr-code'),
  stays('util-barcode', '/utilitarios/codigo-de-barras'),
  stays('util-password', '/utilitarios/senhas'),
  stays('util-units', '/utilitarios/unidades'),
  stays('util-file-info', '/utilitarios/informacoes'),
  stays('util-zip', '/utilitarios/compactar'),
  moves('util-unzip', '/utilitarios/extrair', 'util-zip', 'modo=extrair'),
]
