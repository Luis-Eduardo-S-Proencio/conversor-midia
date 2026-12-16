import type { ReactNode, Ref } from 'react'
import type { Category } from '../../app/tool-catalog'
import { TopAppBar } from '../../components/layout/TopAppBar'
import { Dropzone } from '../../components/tool/Dropzone'
import { PageDropOverlay } from '../../components/tool/PageDropOverlay'
import { ToolMenuButton } from '../../components/tool/ToolMenuButton'
import { Alert } from '../../components/ui/Alert'
import type { InputSpec } from '../kit/types'
import { acceptFor, inputHint } from '../kit/useKitFiles'

interface EditorPageProps {
  /** Com algum arquivo aberto, o editor; senão, a tela de escolher. */
  editor: ReactNode | null
  title: string
  backTo: string
  media: Category
  /** O que o editor faz, numa frase. */
  lead: string
  input: InputSpec
  supported: boolean
  problems: readonly string[]
  /** Algum arquivo ainda está abrindo. */
  opening: boolean
  onFiles: (files: File[]) => void
  pickerButton: Ref<HTMLButtonElement>
  buttonLabel: string
  dragLabel: string
  dragging: boolean
  announcement: string
}

/** A página de um editor: escolher os arquivos e, com o primeiro aberto, o editor em tela cheia. */
export function EditorPage({ editor, title, backTo, media, lead, input, supported, problems, opening, onFiles, pickerButton, buttonLabel, dragLabel, dragging, announcement }: EditorPageProps) {
  return (
    <>
      {editor ?? (
        <>
          <title>{`${title} · Media Tools`}</title>
          <TopAppBar title={title} backTo={backTo} actions={<ToolMenuButton media={media} />} />
          <div className="mx-auto grid w-full max-w-editor gap-4 px-(--gutter) pt-2 pb-6">
            <p className="max-w-text text-secondary text-fg-muted">{lead}</p>
            {!supported ? (
              <Alert variant="error" title="Navegador sem suporte" live={false}>
                Este navegador não tem os recursos necessários para processar arquivos. Use uma versão recente do Chrome, Edge, Firefox ou Safari.
              </Alert>
            ) : (
              <>
                {problems.length > 0 && (
                  <Alert variant="error" title="Não foi possível abrir">
                    <ul className="grid gap-1">
                      {problems.map((text) => (
                        <li key={text}>{text}</li>
                      ))}
                    </ul>
                  </Alert>
                )}
                <Dropzone
                  buttonRef={pickerButton}
                  accept={acceptFor(input)}
                  onFiles={onFiles}
                  buttonLabel={buttonLabel}
                  dragLabel={dragLabel}
                  disabled={opening}
                  hint={opening ? 'Abrindo…' : inputHint(input)}
                  className="lg:min-h-80"
                />
              </>
            )}
          </div>
        </>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <PageDropOverlay active={dragging} label="Solte para abrir" />
    </>
  )
}
