import { speedLabel } from '../../../core/video/effects'
import { formatDuration, formatTime } from '../../../core/video/time'
import { isFreeze, type Piece } from '../../../core/video/timeline'

/** Marca da régua: segundos inteiros como "0:04"; meios segundos, "0:04,5". */
export const tickLabel = (tick: number) => (Number.isInteger(tick) ? formatDuration(tick) : formatTime(tick).replace(/0$/, ''))

/** "Segmento 2 de 3: de 0:01,00 a 0:02,00 do vídeo original, a 2×, ao contrário" (com vários vídeos, o nome do vídeo dele). */
export function pieceLabel(piece: Piece, index: number, count: number, video?: string): string {
  const name = `Segmento ${index + 1} de ${count}${video ? `, de ${video}` : ''}`
  if (isFreeze(piece)) return `${name}: quadro parado de ${formatTime(piece.start)} do vídeo original, por ${String(piece.hold).replace('.', ',')} s`
  const extras = [piece.speed !== 1 ? `a ${speedLabel(piece.speed)}` : '', piece.reverse ? 'ao contrário' : ''].filter(Boolean)
  return [`${name}: de ${formatTime(piece.start)} a ${formatTime(piece.end)} do vídeo original`, ...extras].join(', ')
}
