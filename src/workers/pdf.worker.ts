/** Worker que escreve PDF (pdf-lib e qpdf): cada tarefa está num módulo de `pdf/`. */
import { compress } from './pdf/compress'
import { editPdf } from './pdf/edit'
import { readForm } from './pdf/forms'
import { imagesToPdf } from './pdf/images-to-pdf'
import { assemble } from './pdf/pages'
import { protect, repair, unlock } from './pdf/security'
import { addTextLayer } from './pdf/text-layer'
import { serveTasks } from './rpc-host'

const tasks = {
  assemble,
  editPdf,
  protect,
  unlock,
  repair,
  compress,
  readForm,
  imagesToPdf,
  addTextLayer,
}

export type PdfTasks = typeof tasks

serveTasks(tasks)
