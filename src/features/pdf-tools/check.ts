import type { PageRef } from '../../core/pdf/edit'
import { formatPages } from '../../core/pdf/page-ranges'
import { UserError } from '../../core/user-error'
import type { ExpectedPage } from '../../workers/pdf-check'
import { runPdfReader } from '../../workers/pdf-reader-client'
import type { PdfPageBox } from '../../workers/pdf-reader.worker'

const BROKEN = 'O PDF gerado não passou na conferência automática e, por segurança, não foi liberado para baixar. O arquivo original não foi alterado. Se o problema continuar, use Reparar PDF no original e tente novamente com a cópia reparada.'

export interface CheckRequest {
  sources: readonly Blob[]
  /** As páginas de cada arquivo de origem, como aparecem. */
  boxes: ReadonlyArray<readonly PdfPageBox[]>
  outputs: ReadonlyArray<{ file: Blob; refs: readonly PageRef[] }>
  /** A ferramenta desenha por cima das páginas (numeração, marca-d'água). */
  adds?: boolean
}

/** O que se espera de cada página do resultado, pelo que foi pedido. */
export function expectedPages(refs: readonly PageRef[], boxes: CheckRequest['boxes']): ExpectedPage[] {
  return refs.map(({ file, page, rotation = 0 }) => {
    const box = page < 0 ? undefined : boxes[file]?.[page]
    if (!box) return {}
    const turned = rotation % 180 !== 0
    return { size: { width: turned ? box.height : box.width, height: turned ? box.width : box.height }, from: { file, page } }
  })
}

/**
 * Abre o que foi gerado com outro leitor e compara com os originais. Um arquivo que não abre, com páginas a mais, a
 * menos ou de outro tamanho não é entregue; uma página com algo a menos é avisada.
 */
export async function checkPdfs({ sources, boxes, outputs, adds = false }: CheckRequest, signal: AbortSignal): Promise<string[]> {
  const results = await runPdfReader('check', { sources: [...sources], adds, outputs: outputs.map(({ file, refs }) => ({ file, pages: expectedPages(refs, boxes) })) }, { signal })
  if (results.some(({ broken }) => broken)) throw new UserError(BROKEN)
  return results.flatMap(({ changed }, index) => {
    if (changed.length === 0) return []
    const where = outputs.length > 1 ? ` do arquivo ${index + 1}` : ''
    return [changed.length === 1 ? `Confira a página ${changed[0]}${where}: parte do conteúdo pode não ter sido mantida.` : `Confira as páginas ${formatPages(changed)}${where}: parte do conteúdo pode não ter sido mantida.`]
  })
}
