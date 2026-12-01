/** Worker que escreve PDF (pdf-lib e qpdf): cada tarefa está num módulo de `pdf/`. */
import type { PdfElement } from '../core/pdf/elements'
import { compress } from './pdf/compress'
import { drawElements } from './pdf/draw'
import { fillForm, readForm } from './pdf/forms'
import { imagesToPdf } from './pdf/images-to-pdf'
import { loadPdf, savePdf } from './pdf/load'
import { assemble } from './pdf/pages'
import { protect, readMetadata, repair, unlock, writeMetadata } from './pdf/security'
import { stampTexts, watermark } from './pdf/stamp'
import { addTextLayer } from './pdf/text-layer'
import { serveTasks, type TaskContext } from './rpc-host'

const tasks = {
  assemble,
  stampTexts,
  watermark,
  protect,
  unlock,
  readMetadata,
  writeMetadata,
  repair,
  compress,
  readForm,
  fillForm,
  imagesToPdf,
  addTextLayer,
  async edit({ file, elements }: { file: Blob; elements: readonly PdfElement[] }, context: TaskContext): Promise<{ blob: Blob; replaced: number }> {
    const doc = await loadPdf(file)
    const replaced = await drawElements(doc, elements, context.progress)
    return { blob: await savePdf(doc), replaced }
  },
}

export type PdfTasks = typeof tasks

serveTasks(tasks)
