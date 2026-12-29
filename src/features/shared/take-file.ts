/**
 * Arquivos escolhidos dentro de uma ferramenta já aberta (logotipo, imagem na página, figura no vídeo, legenda): copiados
 * ao escolher, como os abertos na entrada. O Android pode recusar as leituras seguintes, já na prévia ou na exportação
 * (ver `local-file.ts`).
 */
import { detectFileKind, kindList, type FileKind } from '../../core/file-kind'
import { openBitmap } from '../../core/image/open-bitmap'
import { keepFile } from '../../core/local-file'
import { UserError } from '../../core/user-error'

/** A cópia do arquivo, recusada quando não é de um dos tipos (pelo conteúdo, não pelo nome). */
export async function takeFile(file: File, kinds?: readonly FileKind[]): Promise<File> {
  const kept = await keepFile(file)
  if (kinds && !kinds.includes(await detectFileKind(kept))) throw new UserError(`Escolha um arquivo ${kindList(kinds)}.`)
  return kept
}

/** A cópia da imagem e as medidas dela; abrir também prova que o navegador a lê. */
export async function takeImage(file: File, kinds?: readonly FileKind[]): Promise<{ file: File; width: number; height: number }> {
  const kept = await takeFile(file, kinds)
  const bitmap = await openBitmap(kept).catch((error: unknown) => {
    if (import.meta.env.DEV) console.warn(error)
    throw new UserError('Não foi possível abrir esta imagem. Ela pode estar corrompida.')
  })
  const { width, height } = bitmap
  bitmap.close()
  return { file: kept, width, height }
}

/** A mensagem para a pessoa: a do erro previsto ou a frase da tela. */
export function problemOf(failure: unknown, fallback: string): string {
  if (import.meta.env.DEV && !(failure instanceof UserError)) console.error(failure)
  return failure instanceof UserError ? failure.message : fallback
}
