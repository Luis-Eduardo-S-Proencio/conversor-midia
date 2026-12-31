/** Formatos em que o som é salvo. */
export type AudioTarget = 'mp3' | 'wav' | 'm4a' | 'ogg'

/** O que o codificador de AAC (M4A) do Windows aceita, em bits por segundo. */
const M4A_BITRATES = [96_000, 128_000, 160_000, 192_000]

/** A qualidade em que o arquivo sai mesmo: no M4A, a mais próxima da pedida entre as que existem. */
export function bitrateFor(target: AudioTarget, bitrate: number): number {
  if (target !== 'm4a') return bitrate
  return M4A_BITRATES.reduce((best, option) => (Math.abs(option - bitrate) < Math.abs(best - bitrate) ? option : best), 128_000)
}

/** Das qualidades oferecidas (em kbit/s), as que este formato entrega. */
export const bitratesOf = (target: AudioTarget, offered: readonly number[]): number[] => offered.filter((value) => bitrateFor(target, value * 1000) === value * 1000)
