import { ArrowLeftRight, AudioWaveform, Captions, Combine, Gauge, Mic, Minimize2, Scissors, Speech, SquareSplitHorizontal, Timer, Volume2, Waves } from 'lucide-react'
import type { ToolEntry } from './types'

export const AUDIO_TOOLS: readonly ToolEntry[] = [
  {
    id: 'audio-edit',
    title: 'Editar áudio',
    description: 'Cortar, unir, volume e mais',
    icon: AudioWaveform,
    media: 'audio',
    to: '/audio/editar',
    keywords: 'editor de audio editar som musica podcast gravacao voz',
    features: [
      { id: 'audio-trim', title: 'Cortar áudio', description: 'Mantenha apenas um trecho', query: 'painel=cortes', icon: Scissors, keywords: 'aparar recortar musica toque celular trecho ringtone tirar parte' },
      { id: 'audio-join', title: 'Juntar áudios', description: 'Vários áudios em sequência', query: 'painel=cortes', icon: Combine, keywords: 'unir combinar emendar musicas mesclar' },
      { id: 'audio-split', title: 'Dividir áudio', description: 'Um áudio em várias partes', query: 'painel=cortes', icon: SquareSplitHorizontal, keywords: 'separar partir partes faixa' },
      { id: 'audio-volume', title: 'Mudar volume', description: 'Mais alto, mais baixo, nivelado', query: 'painel=volume', icon: Volume2, keywords: 'aumentar diminuir som baixo alto normalizar equalizar ganho' },
      { id: 'audio-speed', title: 'Velocidade do áudio', description: 'Mais rápido ou mais lento', query: 'painel=velocidade', icon: Gauge, keywords: 'acelerar desacelerar lento rapido tom pitch' },
      { id: 'audio-silence', title: 'Remover silêncio', description: 'Remova as pausas', query: 'painel=limpeza', icon: Timer, keywords: 'tirar pausas silencios podcast cortar vazio' },
      { id: 'audio-denoise', title: 'Reduzir ruído', description: 'Menos chiado de fundo', query: 'painel=limpeza', icon: Waves, keywords: 'remover ruido chiado barulho de fundo limpar audio' },
    ],
  },
  { id: 'audio-convert', title: 'Converter áudio', description: 'MP3, WAV, M4A e OGG', icon: ArrowLeftRight, media: 'audio', to: '/audio/converter', keywords: 'mp3 para wav wav para mp3 m4a para mp3 aac para mp3 ogg para mp3 flac opus formato transformar musica' },
  { id: 'audio-compress', title: 'Comprimir áudio', description: 'Reduza o tamanho do arquivo', icon: Minimize2, media: 'audio', to: '/audio/comprimir', keywords: 'diminuir reduzir tamanho audio bitrate qualidade leve whatsapp' },
  { id: 'audio-record', title: 'Gravar áudio', description: 'Grave pelo microfone', icon: Mic, media: 'audio', to: '/audio/gravar', keywords: 'gravador microfone voz gravacao', standalone: true },
  {
    id: 'audio-transcribe',
    title: 'Transcrever áudio',
    description: 'Fala em texto e legenda',
    icon: Speech,
    media: 'audio',
    to: '/audio/transcrever',
    single: true,
    keywords: 'transcricao transcrever fala para texto voz para texto audio para texto ditado legenda legendas srt vtt aula reuniao entrevista whatsapp ata whisper',
    // Oferecida também para um vídeo aberto (a fala dele vira texto e legenda), com o próprio nome.
    features: [{ id: 'video-transcribe', title: 'Transcrever vídeo', description: 'Fala do vídeo em texto e legenda', query: 'de=video', icon: Captions, receives: 'video', single: true, keywords: 'transcrever video legenda automatica gerar legenda srt vtt fala do video em texto' }],
  },
]
