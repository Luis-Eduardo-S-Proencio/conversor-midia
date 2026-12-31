import { EncodedPacketSink, type InputAudioTrack, type InputVideoTrack } from 'mediabunny'

/** Precisão da busca pelo fim do que dá para ler, em segundos: menos que um quadro. */
const END_PRECISION = 0.005
/** Diferença a partir da qual o arquivo conta como incompleto (menos que isso é só o arredondamento do fim). */
export const MISSING_SECONDS = 0.25

/**
 * Até onde uma faixa pode ser lida. O índice do MP4 e do MOV fica no começo do arquivo e cita também o que não chegou:
 * num envio que parou no meio, ele promete os 10 s, e os bytes acabam nos 4. Os outros formatos não têm esse índice.
 */
export async function playableEnd(track: InputVideoTrack | InputAudioTrack): Promise<number> {
  const sink = new EncodedPacketSink(track)
  const end = await track.computeDuration()
  if (await sink.getPacket(Infinity)) return end
  let low = await track.getFirstTimestamp()
  let last = await sink.getPacket(low)
  for (let high = end; last && high - low > END_PRECISION; ) {
    const middle = (low + high) / 2
    const packet = await sink.getPacket(middle)
    if (packet) [low, last] = [middle, packet]
    else high = middle
  }
  return last ? last.timestamp + last.duration : 0
}
