import type { AudioTarget } from '../../workers/media/pcm'

/**
 * Os formatos de áudio que dependem do codificador do navegador: o Firefox não gera AAC (M4A), e o Safari antigo, nem
 * AAC nem Opus. O MP3 vem com o site e o WAV não precisa de codificador.
 */
const ENCODERS: Partial<Record<AudioTarget, AudioEncoderConfig>> = {
  m4a: { codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 48_000, bitrate: 128_000 },
  ogg: { codec: 'opus', numberOfChannels: 2, sampleRate: 48_000, bitrate: 128_000 },
}

const missing = new Set<AudioTarget>()

async function canEncode(config: AudioEncoderConfig): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false
  try {
    return (await AudioEncoder.isConfigSupported(config)).supported === true
  } catch {
    return false // configuração que o navegador nem reconhece
  }
}

/** Descobre o que este navegador gera; chamada ao carregar a ferramenta, antes de a tela aparecer. */
export async function detectAudioSupport(): Promise<void> {
  for (const [target, config] of Object.entries(ENCODERS) as Array<[AudioTarget, AudioEncoderConfig]>) {
    if (await canEncode(config)) missing.delete(target)
    else missing.add(target)
  }
}

export const canSaveAudio = (target: string): boolean => !missing.has(target as AudioTarget)

/** Por que há formatos desligados; `null` quando todos funcionam. */
export function missingAudioNote(): string | null {
  if (missing.size === 0) return null
  const labels = [...missing].map((target) => target.toUpperCase())
  return `${labels.join(' e ')} ${labels.length > 1 ? 'indisponíveis' : 'indisponível'}: este navegador não gera ${labels.length > 1 ? 'esses formatos' : 'esse formato'}. Escolha MP3 ou use o Chrome, o Edge ou o Safari.`
}
