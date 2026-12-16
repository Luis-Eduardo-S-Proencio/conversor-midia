import { editInput, formChanged, samePages, type PdfProject } from '../../../core/pdf/edit'
import { safeBaseName } from '../../../core/file-name'
import { runPdf } from '../../../workers/pdf-client'
import type { RunResult } from '../../kit/types'
import type { RunTask } from '../../kit/useRun'
import { baseName, pagesLabel } from '../common'

export interface PdfExport {
  file: File
  project: PdfProject
  /** Páginas do arquivo. */
  count: number
  /** As respostas que já estavam no formulário. */
  initialForm: Readonly<Record<string, string>>
}

/**
 * O fim do nome conta o que mudou, como nas ferramentas que o editor reuniu: "-preenchido" só com o formulário,
 * "-assinado" só com assinaturas, "-numerado", "-cabecalho" e "-marca" só com cada uma das marcas repetidas,
 * "-organizado" só com as páginas; com mais de uma coisa, "-editado".
 */
export function outputSuffix({ project, count, initialForm }: Omit<PdfExport, 'file'>): string {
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
const FLATTENED_NOTE = 'Como as páginas foram alteradas, os campos do formulário foram convertidos em texto fixo.'

/** Uma exportação só, com tudo: o Worker abre o PDF uma vez e grava uma vez. */
export async function exportPdf(input: PdfExport, task: RunTask): Promise<RunResult> {
  const { file, project, count, initialForm } = input
  const { blob, replaced, failed, flattened } = await runPdf('editPdf', editInput(file, project, count, initialForm, { fileName: safeBaseName(file.name, ''), date: new Date().toLocaleDateString('pt-BR') }), task)
  return {
    files: [{ name: `${baseName(file)}-${outputSuffix(input)}.pdf`, blob }],
    details: [{ label: 'Páginas', value: pagesLabel(project.pages.length) }],
    notes: [
      ...(replaced > 0 ? [REPLACED_NOTE] : []),
      ...(failed > 0 ? [`${failed === 1 ? '1 campo não aceitou' : `${failed} campos não aceitaram`} a resposta.`] : []),
      ...(flattened ? [FLATTENED_NOTE] : []),
    ],
  }
}
