import { categoryInfo, toolById } from '../../../app/tool-catalog'
import { EditorPage } from '../../editor/EditorPage'
import { useEditorFiles } from '../../editor/useEditorFiles'
import { acceptFor } from '../../kit/useKitFiles'
import { PDF_INPUT, inspectPdf, type PdfInfo } from '../common'
import { PdfEditor } from './PdfEditor'

/** As páginas são lidas e desenhadas num Worker, com o canvas dele (Safari a partir do 16.4). */
const SUPPORTED = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
const ACCEPT = acceptFor(PDF_INPUT)

interface PdfEditScreenProps {
  toolId: 'pdf-edit' | 'pdf-sign'
  lead: string
  /** O grupo aberto ao entrar. */
  startPanel?: string
}

/** Escolher o PDF e, com ele aberto, o editor em tela cheia. */
function PdfEditScreen({ toolId, lead, startPanel }: PdfEditScreenProps) {
  const entry = toolById(toolId)
  const backTo = categoryInfo(entry.media).to
  const files = useEditorFiles<PdfInfo>({ kind: 'document', input: PDF_INPUT, inspect: inspectPdf, supported: SUPPORTED })
  const { ready, opened, problems, add, setLocked } = files
  const [item] = ready
  return (
    <EditorPage
      editor={item?.info ? <PdfEditor key={item.id} title={entry.title} backTo={backTo} item={item} startPanel={startPanel} signing={toolId === 'pdf-sign'} accept={ACCEPT} onReplace={add} onBusy={setLocked} /> : null}
      title={entry.title}
      backTo={backTo}
      media={entry.media}
      lead={lead}
      input={PDF_INPUT}
      supported={SUPPORTED}
      problems={problems}
      opened={opened}
      readingStep="Lendo as páginas do documento"
      onFiles={add}
      pickerButton={files.pickerButton}
      buttonLabel="Selecionar PDF"
      dragLabel="Arraste um PDF para cá"
      dragging={files.dragging}
      announcement={files.announcement}
    />
  )
}

/** Editar PDF: escrever, marcar, assinar, preencher, organizar as páginas e repetir textos e marcas nelas. */
export function PdfEditPage() {
  return <PdfEditScreen toolId="pdf-edit" lead="Adicione textos, imagens e formas, destaque trechos, desenhe, assine, preencha formulários, organize e numere as páginas, tudo antes de salvar." />
}

/** Assinar PDF: o mesmo editor, aberto na assinatura. */
export function PdfSignPage() {
  return <PdfEditScreen toolId="pdf-sign" lead="Desenhe a assinatura, digite o nome ou use uma imagem e posicione-a no documento." startPanel="assinar" />
}
