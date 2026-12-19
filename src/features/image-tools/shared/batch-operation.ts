import type { Operation } from '../../../core/operation'
import type { BatchItem, BatchState } from './batch-state'

/**
 * O processamento de um lote como a tela o mostra. Com várias imagens, uma parte da trilha por imagem. Com uma só não
 * há número de verdade até ela acabar, a não ser que a ferramenta diga quanto da imagem já foi feito (a IA leva minutos
 * por foto). Uma etapa própria ("Baixando o modelo") tem a porcentagem dela, sem se misturar com a das imagens.
 */
export function batchOperation(run: BatchState['run'], items: readonly BatchItem[], verb: string): Omit<Operation, 'id' | 'hint'> | null {
  if (!run) return null
  const { total, completed, partial, stage } = run
  const several = total > 1
  const title = several ? `${verb} ${Math.min(completed + 1, total)} de ${total}` : `${verb} a imagem`
  const subject = items.find((item) => item.status === 'processing')?.name
  if (stage) return { title, subject, stage, value: partial || undefined }
  if (!several) return { title, subject, value: partial || undefined }
  return { title, subject, value: (completed + (partial ?? 0)) / total, parts: { total, done: completed } }
}
