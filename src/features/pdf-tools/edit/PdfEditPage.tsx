import { Hash, Stamp, type LucideIcon } from 'lucide-react'
import { TextLink } from '../../../components/ui/TextLink'
import { categoryInfo, toolById } from '../../../app/tool-catalog'
import { EditorPage } from '../../editor/EditorPage'
import { useEditorFiles } from '../../editor/useEditorFiles'
import { acceptFor } from '../../kit/useKitFiles'
import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { PDF_INPUT, inspectPdf, type PdfInfo } from '../common'
import { PdfEditor, type EditorFocus } from './PdfEditor'

/** As páginas são lidas e desenhadas num Worker, com o canvas dele (Safari a partir do 16.4). */
const SUPPORTED = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
const ACCEPT = acceptFor(PDF_INPUT)

/** Na tela de abrir, a pedido do usuário (29/12/2026): o primeiro parágrafo tem as palavras dele; o segundo leva ao serviço oficial. */
const SIGN_DISCLAIMER = (
  <>
    <p>Esta ferramenta insere uma representação visual da sua assinatura. Ela não emite certificado digital nem garante, por si só, a autenticidade ou integridade do documento.</p>
    <p>
      Ela não equivale à assinatura eletrônica do GOV.BR nem à assinatura com certificado ICP-Brasil. Se o documento exigir uma assinatura eletrônica, use o{' '}
      <TextLink href="https://www.gov.br/pt-br/servicos/assinatura-eletronica">serviço oficial e gratuito do GOV.BR</TextLink>, disponível para contas prata ou ouro.
    </p>
  </>
)

interface PdfEditScreenProps {
  toolId: 'pdf-edit' | 'pdf-sign'
  /** O grupo aberto ao entrar. */
  startPanel?: string
  focus?: EditorFocus
  /** O nome da tela, quando não é o da ferramenta. */
  title?: string
  icon?: LucideIcon
  disclaimer?: ReactNode
}

/** Escolher o PDF e, com ele aberto, o editor em tela cheia. */
function PdfEditScreen({ toolId, startPanel, focus, title, icon, disclaimer }: PdfEditScreenProps) {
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
      disclaimer={disclaimer}
    />
  )
}

/** As funções do Editar PDF com tela própria: o endereço diz qual ("?painel=numerar"). */
const FOCUSED: Record<EditorFocus, { title: string; icon: LucideIcon }> = {
  numerar: { title: 'Numerar páginas', icon: Hash },
  'marca-dagua': { title: 'Adicionar marca-d’água', icon: Stamp },
}

/** Editar PDF: escrever, marcar, assinar, preencher, organizar as páginas e repetir textos e marcas nelas. */
export function PdfEditPage() {
  const wanted = useSearchParams()[0].get('painel')
  const focus = (Object.keys(FOCUSED) as EditorFocus[]).find((id) => id === wanted)
  if (focus) return <PdfEditScreen toolId="pdf-edit" focus={focus} {...FOCUSED[focus]} />
  return <PdfEditScreen toolId="pdf-edit" />
}

/** Inserir imagem de assinatura (era Assinar PDF até 29/12/2026): o mesmo editor, aberto na assinatura. */
export function PdfSignPage() {
  return <PdfEditScreen toolId="pdf-sign" startPanel="assinar" disclaimer={SIGN_DISCLAIMER} />
}
