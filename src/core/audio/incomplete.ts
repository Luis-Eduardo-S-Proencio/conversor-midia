import { formatDuration } from '../video/time'

export interface AudioLength {
  name: string
  /** O que dá para usar, em segundos. */
  duration: number
  /** O que o arquivo anuncia, só quando falta uma parte. */
  declaredDuration?: number
}

/** O que falta nos áudios abertos (um envio que parou no meio, um pedaço estragado); `null` quando estão todos inteiros. */
export function incompleteAudio(files: readonly AudioLength[], named = files.length > 1): string | null {
  const cut = files.flatMap(({ name, duration, declaredDuration }) => (declaredDuration === undefined ? [] : [{ name, length: `${formatDuration(Math.max(1, duration))} de ${formatDuration(Math.round(declaredDuration))}` }]))
  const [first] = cut
  if (!first) return null
  if (cut.length === 1) return `${named ? first.name : 'Este arquivo'} está incompleto ou danificado: apenas ${first.length} podem ser usados. Se possível, use outra cópia do áudio.`
  const list = cut.map(({ name, length }) => `${name} (${length})`)
  return `${cut.length} arquivos estão incompletos ou danificados: ${list.slice(0, -1).join(', ')} e ${list.at(-1)}. Se possível, use outras cópias.`
}
