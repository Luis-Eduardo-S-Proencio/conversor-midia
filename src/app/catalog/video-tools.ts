import { ArrowLeftRight, Captions, Combine, Crop, Film, Gauge, ImagePlay, ImageUp, Minimize2, Monitor, Music, Ratio, Rewind, RotateCw, Scissors, SlidersHorizontal, Snowflake, SquareSplitHorizontal, Stamp, Volume2, VolumeX } from 'lucide-react'
import type { FileKind } from '../../core/file-kind'
import type { ToolEntry } from './types'

/** As que abrem também MKV; as outras ferramentas de vídeo o recusam, e ele não é oferecido a elas. */
const VIDEO_WITH_MKV: readonly FileKind[] = ['mp4', 'mov', 'webm', 'mkv']

export const VIDEO_TOOLS: readonly ToolEntry[] = [
  { id: 'video-edit', title: 'Editar vídeo', description: 'Corte, texto, filtro e mais', icon: Scissors, media: 'video', to: '/videos/editar', keywords: 'aparar trecho texto titulo filtro efeito velocidade', features: [{ id: 'video-cut', title: 'Cortar vídeo', description: 'Tire as partes que não quer', query: 'painel=edicao', keywords: 'cortar aparar trecho tirar excluir partes comeco fim' }] },
  { id: 'video-crop', title: 'Recortar vídeo', description: 'Corte as bordas do quadro', icon: Crop, media: 'video', to: '/videos/recortar', keywords: 'recortar bordas enquadrar quadro' },
  { id: 'video-compress', title: 'Comprimir vídeo', description: 'Deixe menor para enviar', icon: Minimize2, media: 'video', to: '/videos/comprimir', keywords: 'diminuir reduzir tamanho peso video whatsapp email discord mb leve', opens: VIDEO_WITH_MKV, features: [{ id: 'video-resize', title: 'Mudar resolução', description: 'De 1080p até 360p', query: 'modo=resolucao', icon: Monitor, keywords: 'reduzir resolucao 1080p 720p 480p hd' }, { id: 'video-bitrate', title: 'FPS e bitrate', description: 'Quadros por segundo e taxa', query: 'modo=avancado', icon: SlidersHorizontal, keywords: 'alterar fps bitrate taxa quadros por segundo 30 60' }] },
  { id: 'video-convert', title: 'Converter vídeo', description: 'MP4, MOV, WEBM, MKV ou só o som', icon: ArrowLeftRight, media: 'video', to: '/videos/converter', keywords: 'mp4 para webm webm para mp4 mov para mp4 mp4 para mov mkv para mp4 mp4 para mkv formato transformar', opens: VIDEO_WITH_MKV, features: [{ id: 'video-audio', title: 'Extrair áudio', description: 'Salve só o som, em MP3 ou M4A', query: 'saida=som', icon: Music, keywords: 'tirar som musica do video mp4 para mp3 audio', alsoIn: ['audio'] }] },
  { id: 'video-gif', title: 'Criar GIF', description: 'Um trecho de até 15 segundos', icon: ImagePlay, media: 'video', to: '/videos/gif', keywords: 'video para gif animado transformar meme', opens: VIDEO_WITH_MKV },
  { id: 'video-join', title: 'Unir vídeos', description: 'Vários vídeos em um só', icon: Combine, media: 'video', to: '/videos/unir', keywords: 'juntar dois videos combinar emendar mesclar merge', minFiles: 2 },
  { id: 'video-split', title: 'Dividir vídeo', description: 'Um vídeo em várias partes', icon: SquareSplitHorizontal, media: 'video', to: '/videos/dividir', keywords: 'separar partir cortar em partes status whatsapp' },
  { id: 'video-aspect', title: 'Mudar proporção', description: '16:9, 9:16, 1:1 e 4:5', icon: Ratio, media: 'video', to: '/videos/proporcao', keywords: 'formato vertical horizontal quadrado reels stories tiktok youtube shorts fundo desfocado' },
  { id: 'video-rotate', title: 'Girar e espelhar vídeo', description: 'Acerte a orientação', icon: RotateCw, media: 'video', to: '/videos/girar', keywords: 'rotacionar virar espelhar video deitado de cabeca para baixo' },
  { id: 'video-speed', title: 'Mudar velocidade', description: 'Câmera lenta ou acelerado', icon: Gauge, media: 'video', to: '/videos/velocidade', keywords: 'acelerar camera lenta slow motion timelapse rapido devagar' },
  { id: 'video-reverse', title: 'Vídeo ao contrário', description: 'De trás para a frente', icon: Rewind, media: 'video', to: '/videos/ao-contrario', keywords: 'inverter reverso tras para frente rebobinar boomerang' },
  { id: 'video-freeze', title: 'Congelar quadro', description: 'Pare a imagem por um tempo', icon: Snowflake, media: 'video', to: '/videos/congelar', keywords: 'pausar parar imagem frame congelado freeze' },
  { id: 'video-frames', title: 'Extrair quadros', description: 'Imagens do vídeo', icon: Film, media: 'video', to: '/videos/quadros', keywords: 'frames fotos do video tirar print captura video para imagem jpg png' },
  { id: 'video-thumbnail', title: 'Criar miniatura', description: 'Capa a partir do vídeo', icon: ImageUp, media: 'video', to: '/videos/miniatura', keywords: 'thumbnail capa youtube foto do video' },
  { id: 'video-watermark', title: 'Marca d’água no vídeo', description: 'Texto ou logo no vídeo', icon: Stamp, media: 'video', to: '/videos/marca-dagua', keywords: 'marca dagua marca de agua logo video' },
  { id: 'video-subtitles', title: 'Adicionar legendas', description: 'Grave um arquivo SRT no vídeo', icon: Captions, media: 'video', to: '/videos/legendas', keywords: 'legenda srt vtt subtitulo traducao' },
  { id: 'video-mute', title: 'Remover áudio', description: 'Deixe o vídeo sem som', icon: VolumeX, media: 'video', to: '/videos/remover-audio', keywords: 'tirar som mudo silenciar sem audio' },
  { id: 'video-add-audio', title: 'Adicionar ou trocar áudio', description: 'Ponha música ou outro som', icon: Music, media: 'video', to: '/videos/trocar-audio', keywords: 'colocar musica trilha narracao substituir audio adicionar som' },
  { id: 'video-silence', title: 'Silenciar trechos', description: 'Som mudo em partes', icon: Volume2, media: 'video', to: '/videos/silenciar', keywords: 'censurar palavrao bip mutar trecho parte do audio' },
]
