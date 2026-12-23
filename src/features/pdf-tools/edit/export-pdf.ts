import { editInput, formChanged, samePages, type PdfProject } from '../../../core/pdf/edit'
import { lossNotes } from '../../../core/pdf/losses'
import { positionsText } from '../../../core/pdf/page-ranges'
import { safeBaseName } from '../../../core/file-name'
import { runPdf } from '../../../workers/pdf-client'
import type { PdfPageBox } from '../../../workers/pdf-reader.worker'
import type { RunResult } from '../../kit/types'
import type { RunTask } from '../../kit/useRun'
import { checkPdfs } from '../check'
import { baseName, pagesLabel } from '../common'
import type { FreeMargins } from './useFreeMargins'

export interface PdfExport {
  file: File
  project: PdfProject
  /** Páginas do arquivo. */
  count: number
  /** As respostas que já estavam no formulário. */
  initialForm: Readonly<Record<string, string>>
  /** As páginas do arquivo, como aparecem. */
  boxes: readonly PdfPageBox[]
  /** Onde a numeração muda de distância para não cobrir o conteúdo. */
  free: FreeMargins
}

/**
 * O fim do nome conta o que mudou, como nas ferramentas que o editor reuniu: "-preenchido" só com o formulário,
 * "-assinado" só com assinaturas, "-numerado", "-cabecalho" e "-marca" só com cada uma das marcas repetidas,
 * "-organizado" só com as páginas; com mais de uma coisa, "-editado".
 */
export function outputSuffix({ project, count, initialForm }: Pick<PdfExport, 'project' | 'count' | 'initialForm'>): string {
  const items = project.pages.flatMap((page) => page.elements)
  const changes = [
    ...(samePages(project.pages, count) ? [] : ['organizado']),
    ...(items.length === 0 ? [] : items.every((item) => item.signature) ? ['assinado'] : ['editado']),
    ...(formChanged(project.form, initialForm) ? ['preenchido'] : []),
    ...(project.stamps.numbers.on ? ['numerado'] : []),
    ...(project.stamps.header.on ? ['cabecalho'] : []),
    ...(project.stamps.watermark.on ? ['marca'] : []),
  ]
  return changes.length === 1 ? (changes[0] ?? 'editado') : 'editado'
}

const REPLACED_NOTE = 'Alguns caracteres não existem nas fontes padrão do PDF e foram substituídos por "?".'

/** Uma exportação só, com tudo: o Worker abre o PDF uma vez, grava uma vez, e outro leitor confere antes de entregar. */
export async function exportPdf(input: PdfExport, task: RunTask): Promise<RunResult> {
  const { file, project, count, initialForm, boxes, free } = input
  const edit = editInput(file, project, count, initialForm, { fileName: safeBaseName(file.name, ''), date: new Date().toLocaleDateString('pt-BR'), margins: free.margins })
  const { signal, onStep } = task
  const { blob, replaced, failed, lost } = await runPdf('editPdf', edit, { signal, onStep, onProgress: (value) => task.onProgress(value * 0.9) })
  onStep('Conferindo o resultado')
  const refs = edit.pages ?? Array.from({ length: count }, (_, page) => ({ file: 0, page }))
  const problems = await checkPdfs({ sources: [file], boxes: [boxes], outputs: [{ file: blob, refs }], adds: true }, signal)
  task.onProgress(1)
  return {
    files: [{ name: `${baseName(file)}-${outputSuffix(input)}.pdf`, blob }],
    details: [{ label: 'Páginas', value: pagesLabel(project.pages.length) }],
    notes: [
      ...(replaced > 0 ? [REPLACED_NOTE] : []),
      ...(failed > 0 ? [`${failed === 1 ? '1 campo não aceitou' : `${failed} campos não aceitaram`} a resposta.`] : []),
      ...(free.blocked.length > 0 ? [`${free.blocked.length === 1 ? 'Na' : 'Nas'} ${positionsText(free.blocked)}, não havia espaço livre, e o número ficou sobre o conteúdo.`] : []),
      ...lossNotes(lost),
      ...problems,
    ],
  }
}
