import { ArrowLeftRight, Combine, Gauge, Mic, Minimize2, Scissors, SquareSplitHorizontal, Timer, Volume2, Waves } from 'lucide-react'
import type { ToolEntry } from './types'

export const AUDIO_TOOLS: readonly ToolEntry[] = [
  { id: 'audio-convert', title: 'Converter áudio', description: 'MP3, WAV, M4A e OGG', icon: ArrowLeftRight, media: 'audio', group: 'convert', to: '/audio/converter', keywords: 'mp3 para wav wav para mp3 m4a para mp3 aac para mp3 ogg para mp3 flac opus formato transformar musica' },
  { id: 'audio-trim', title: 'Cortar áudio', description: 'Fique só com um trecho', icon: Scissors, media: 'audio', group: 'edit', to: '/audio/cortar', keywords: 'aparar recortar musica toque celular trecho ringtone' },
  { id: 'audio-join', title: 'Juntar áudios', description: 'Vários sons em sequência', icon: Combine, media: 'audio', group: 'edit', to: '/audio/juntar', keywords: 'unir combinar emendar musicas mesclar', minFiles: 2 },
  { id: 'audio-split', title: 'Dividir áudio', description: 'Um som em várias partes', icon: SquareSplitHorizontal, media: 'audio', group: 'edit', to: '/audio/dividir', keywords: 'separar partir partes faixa' },
  { id: 'audio-volume', title: 'Mudar volume', description: 'Mais alto, mais baixo, nivelado', icon: Volume2, media: 'audio', group: 'edit', to: '/audio/volume', keywords: 'aumentar diminuir som baixo alto normalizar equalizar ganho' },
  { id: 'audio-speed', title: 'Velocidade do áudio', description: 'Mais rápido ou mais lento', icon: Gauge, media: 'audio', group: 'edit', to: '/audio/velocidade', keywords: 'acelerar desacelerar lento rapido tom pitch' },
  { id: 'audio-silence', title: 'Remover silêncio', description: 'Tire as pausas', icon: Timer, media: 'audio', group: 'edit', to: '/audio/remover-silencio', keywords: 'tirar pausas silencios podcast cortar vazio' },
  { id: 'audio-denoise', title: 'Reduzir ruído', description: 'Menos chiado de fundo', icon: Waves, media: 'audio', group: 'edit', to: '/audio/reduzir-ruido', keywords: 'remover ruido chiado barulho de fundo limpar audio' },
  { id: 'audio-compress', title: 'Comprimir áudio', description: 'Arquivo menor', icon: Minimize2, media: 'audio', group: 'compress', to: '/audio/comprimir', keywords: 'diminuir reduzir tamanho audio bitrate qualidade leve whatsapp' },
  { id: 'audio-record', title: 'Gravar áudio', description: 'Use o microfone', icon: Mic, media: 'audio', group: 'record', to: '/audio/gravar', keywords: 'gravador microfone voz gravacao', standalone: true },
]
