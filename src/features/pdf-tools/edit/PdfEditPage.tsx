import { Hash, Stamp, type LucideIcon } from 'lucide-react'
import { categoryInfo, toolById } from '../../../app/tool-catalog'
import { EditorPage } from '../../editor/EditorPage'
import { useEditorFiles } from '../../editor/useEditorFiles'
import { acceptFor } from '../../kit/useKitFiles'
import { useSearchParams } from 'react-router'
import { PDF_INPUT, inspectPdf, type PdfInfo } from '../common'
import { PdfEditor, type EditorFocus } from './PdfEditor'

/** As páginas são lidas e desenhadas num Worker, com o canvas dele (Safari a partir do 16.4). */
const SUPPORTED = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
const ACCEPT = acceptFor(PDF_INPUT)

interface PdfEditScreenProps {
  toolId: 'pdf-edit' | 'pdf-sign'
  lead: string
  /** O grupo aberto ao entrar. */
  startPanel?: string
  focus?: EditorFocus
  /** O nome da tela, quando não é o da ferramenta. */
  title?: string
  icon?: LucideIcon
}

/** Escolher o PDF e, com ele aberto, o editor em tela cheia. */
function PdfEditScreen({ toolId, lead, startPanel, focus, title, icon }: PdfEditScreenProps) {
  const entry = toolById(toolId)
  const name = title ?? entry.title
  const backTo = categoryInfo(entry.media).to
  const files = useEditorFiles<PdfInfo>({ kind: 'document', input: PDF_INPUT, inspect: inspectPdf, supported: SUPPORTED })
  const { ready, opened, problems, add, setLocked } = files
  const [item] = ready
  return (
    <EditorPage
      editor={item?.info ? <PdfEditor key={`${focus ?? ''}:${item.id}`} title={name} backTo={backTo} item={item} startPanel={startPanel} focus={focus} signing={toolId === 'pdf-sign'} accept={ACCEPT} onReplace={add} onBusy={setLocked} /> : null}
      title={name}
      icon={icon}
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

/** As funções do Editar PDF com tela própria: o endereço diz qual ("?painel=numerar"). */
const FOCUSED: Record<EditorFocus, { title: string; icon: LucideIcon; lead: string }> = {
  numerar: { title: 'Numerar páginas', icon: Hash, lead: 'Escolha a posição, a fonte e o formato dos números e veja o resultado em cada página antes de salvar.' },
  'marca-dagua': { title: 'Adicionar marca-d’água', icon: Stamp, lead: 'Aplique um texto ou uma imagem nas páginas do PDF e veja o resultado antes de salvar.' },
}

/** Editar PDF: escrever, marcar, assinar, preencher, organizar as páginas e repetir textos e marcas nelas. */
export function PdfEditPage() {
  const wanted = useSearchParams()[0].get('painel')
  const focus = (Object.keys(FOCUSED) as EditorFocus[]).find((id) => id === wanted)
  if (focus) return <PdfEditScreen toolId="pdf-edit" focus={focus} {...FOCUSED[focus]} />
  return <PdfEditScreen toolId="pdf-edit" lead="Adicione textos, imagens e formas, destaque trechos, desenhe, assine, preencha formulários, organize e numere as páginas, tudo antes de salvar." />
}

/** Assinar PDF: o mesmo editor, aberto na assinatura. */
export function PdfSignPage() {
  return <PdfEditScreen toolId="pdf-sign" lead="Desenhe a assinatura, digite o nome ou use uma imagem e posicione-a no documento." startPanel="assinar" />
}
