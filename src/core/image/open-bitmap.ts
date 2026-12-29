/**
 * Abrir uma imagem pelo navegador, com novas tentativas. A decodificação falha de vez em quando sem culpa do arquivo
 * (memória apertada no momento, leitura interrompida), e a mesma imagem abre logo depois: sem insistir, a pessoa via
 * "arquivo corrompido" e precisava escolher a foto de novo.
 */
import { pause } from '../turns'

/** Esperas antes de cada nova tentativa (ms): dão tempo de a memória ser liberada. */
const RETRY_DELAYS = [120, 500]

/** Uma tentativa só, na posição em que a imagem aparece (orientação EXIF aplicada). */
export async function decodeOnce(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' })
  } catch (error) {
    // Navegadores que não conhecem o valor "from-image" recusam a opção com TypeError (o padrão também respeita a
    // orientação EXIF).
    if (!(error instanceof TypeError)) throw error
    return createImageBitmap(blob)
  }
}

/** As novas tentativas, depois de uma falha. Lança o último erro quando nenhuma dá certo. */
export async function decodeAgain(blob: Blob, failure: unknown): Promise<ImageBitmap> {
  let last = failure
  for (const delay of RETRY_DELAYS) {
    await pause(delay)
    try {
      return await decodeOnce(blob)
    } catch (error) {
      last = error
    }
  }
  throw last
}

/** A imagem aberta. Quem recebe a fecha. */
export const openBitmap = (blob: Blob): Promise<ImageBitmap> => decodeOnce(blob).catch((error: unknown) => decodeAgain(blob, error))
