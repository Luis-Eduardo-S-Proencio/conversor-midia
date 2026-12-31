import { MATROSKA, MP3, MP4, QTFF, WAVE, WEBM } from 'mediabunny'
import { isMatroskaCutShort } from '../../core/video/matroska-size'
import { MISSING_SECONDS, playableEnd } from '../playable-end'
import type { OpenedAudio } from './pcm'

/* Quanto som o arquivo anuncia, para dizer quando falta uma parte (um envio que parou no meio, um pedaço estragado).
   OGG e AAC não anunciam a duração em lugar nenhum: neles, não há como saber. */

const bytesOf = async (file: Blob, from: number, length: number) => new DataView(await file.slice(from, from + length).arrayBuffer())
const textAt = (view: DataView, at: number, length: number) => (view.byteLength < at + length ? '' : String.fromCharCode(...new Uint8Array(view.buffer, at, length)))

/** O tamanho dos dados que o cabeçalho do WAV anuncia, em segundos. Gravado ao vivo, ele não sabe (zero, ou tudo em 1). */
async function wavSeconds(file: Blob): Promise<number | null> {
  let bytesPerSecond = 0
  for (let at = 12; at + 8 <= file.size; ) {
    const head = await bytesOf(file, at, 24)
    const id = textAt(head, 0, 4)
    const size = head.getUint32(4, true)
    if (id === 'fmt ' && head.byteLength >= 20) bytesPerSecond = head.getUint32(16, true)
    if (id === 'data') return size === 0 || size >= 0xffff_ff00 || bytesPerSecond === 0 ? null : size / bytesPerSecond
    at += 8 + size + (size % 2)
  }
  return null
}

/** Onde o MP3 pode dizer quantos quadros tem: logo no primeiro, depois das etiquetas. */
const MP3_HEAD_BYTES = 8192

/** O MP3 anuncia a duração no quadro "Xing" ou "Info"; sem ele, o que se sabe é só uma conta pelo tamanho do arquivo. */
async function hasMp3Length(file: Blob): Promise<boolean> {
  const start = await bytesOf(file, 0, 10)
  const tags = textAt(start, 0, 3) === 'ID3' && start.byteLength === 10 ? 10 + [6, 7, 8, 9].reduce((size, at) => size * 128 + (start.getUint8(at) & 127), 0) : 0
  const head = await bytesOf(file, tags, MP3_HEAD_BYTES)
  return /Xing|Info/.test(new TextDecoder('latin1').decode(head))
}

async function announced(file: Blob, { input, track, duration }: OpenedAudio): Promise<number | null> {
  const format = await input.getFormat()
  if (format === WAVE) return wavSeconds(file)
  if (format === MP3) return (await hasMp3Length(file)) ? track.getDurationFromMetadata() : null
  if (format === MP4 || format === QTFF) return duration
  if (format === WEBM || format === MATROSKA) return isMatroskaCutShort(new Uint8Array((await bytesOf(file, 0, 1024)).buffer), file.size) ? input.getDurationFromMetadata() : null
  return track.getDurationFromMetadata()
}

/** Quanto do som dá para usar e, só quando falta uma parte, quanto o arquivo anuncia. */
export async function audioLength(file: Blob, opened: OpenedAudio): Promise<{ duration: number; declaredDuration?: number }> {
  const [duration, declared] = await Promise.all([playableEnd(opened.track), announced(file, opened)])
  return { duration, ...(declared !== null && declared - duration > MISSING_SECONDS && { declaredDuration: declared }) }
}
