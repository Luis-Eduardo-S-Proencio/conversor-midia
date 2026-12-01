import type { WorkspaceProps } from './types'
import { PdfPreview } from './PdfPreview'

/** Área de trabalho que só mostra o PDF escolhido. */
export function PdfWorkspace<O, I>({ files }: WorkspaceProps<O, I>) {
  const [item] = files
  return item ? <PdfPreview key={item.id} file={item.file} name={item.file.name} /> : null
}
