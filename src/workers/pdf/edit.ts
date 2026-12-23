/** Editar PDF: tudo numa tarefa, com o arquivo aberto uma vez e gravado uma vez. */
import type { EditInput } from '../../core/pdf/edit'
import type { Loss } from '../../core/pdf/losses'
import type { TaskContext } from '../rpc-host'
import { isSigned, retireSignatures } from './compose'
import { drawElements } from './draw'
import { fillFields } from './forms'
import { loadPdf, savePdf } from './load'
import { arrange } from './pages'
import { stampPages } from './stamp'

export interface EditOutput {
  blob: Blob
  /** Letras que não existem nas fontes padrão do PDF e viraram "?". */
  replaced: number
  /** Campos do formulário que não aceitaram a resposta. */
  failed: number
  /** O que não foi possível levar do original. */
  lost: Loss[]
}

/**
 * Preenche o formulário, monta as páginas de novo (só se a ordem, as cópias ou as páginas em branco mudaram; giros
 * mudam o próprio arquivo), desenha os itens e escreve as marcas repetidas, nesta ordem: os campos vão para as páginas
 * novas já com as respostas, e os itens e as marcas, para as páginas como aparecem no resultado.
 */
export async function editPdf(input: EditInput, context: TaskContext): Promise<EditOutput> {
  context.step('Abrindo o PDF')
  let doc = await loadPdf(input.file)
  const signed = isSigned(doc)
  context.progress(0.15)
  let replaced = 0
  let failed = 0
  if (input.form) context.step('Preenchendo o formulário')
  if (input.form) ({ replaced, failed } = fillFields(doc, input.form))
  context.progress(0.25)
  let lost: Loss[] = []
  if (input.pages) context.step('Montando as páginas')
  if (input.pages) ({ doc, lost } = await arrange(doc, input.pages))
  if (signed) {
    retireSignatures(doc)
    lost = ['signature', ...lost]
  }
  context.progress(0.4)
  context.step('Aplicando as edições')
  replaced += await drawElements(doc, input.elements, (share) => context.progress(0.4 + share * 0.3))
  replaced += await stampPages(doc, input.stamps, (share) => context.progress(0.7 + share * 0.2))
  context.step('Gravando o PDF')
  const blob = await savePdf(doc)
  context.progress(1)
  return { blob, replaced, failed, lost }
}
