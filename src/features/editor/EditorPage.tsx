import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import type { Category } from '../../app/tool-catalog'
import { ToolStage } from '../../components/layout/ToolStage'
import { TopAppBar } from '../../components/layout/TopAppBar'
import { Dropzone } from '../../components/tool/Dropzone'
import { OpeningStage } from '../../components/tool/OpeningStage'
import { PageDropOverlay } from '../../components/tool/PageDropOverlay'
import { ToolMenuButton } from '../../components/tool/ToolMenuButton'
import { Alert } from '../../components/ui/Alert'
import { PANEL_DELAY, useDelayedFlag } from '../../components/ui/useDelayedFlag'
import { subjectOf } from '../../core/operation'
import type { InputSpec, KitFile } from '../kit/types'
import { acceptFor, inputHint } from '../kit/useKitFiles'

interface EditorPageProps {
  /** Com algum arquivo aberto, o editor; senão, a tela de escolher. */
  editor: ReactNode | null
  title: string
  icon?: LucideIcon
  backTo: string
  media: Category
  input: InputSpec
  supported: boolean
  problems: readonly string[]
  /** Os arquivos escolhidos, sem os recusados: enquanto o editor não aparece, estão abrindo. */
  opened: ReadonlyArray<KitFile<unknown>>
  /** O que a leitura faz neste editor, de verdade: "Lendo as páginas". */
  readingStep: string
  onFiles: (files: File[]) => void
  pickerButton: RefObject<HTMLButtonElement | null>
  buttonLabel: string
  dragLabel: string
  dragging: boolean
  announcement: string
  /** Acima da área de abrir: a edição que ficou de outra visita. */
  notice?: ReactNode
  /** Embaixo da área de abrir: o que a pessoa precisa saber antes de usar a ferramenta. */
  disclaimer?: ReactNode
}

/** A página de um editor: escolher os arquivos e, com o primeiro aberto, o editor em tela cheia. */
export function EditorPage({ editor, title, icon, backTo, media, input, supported, problems, opened, readingStep, onFiles, pickerButton, buttonLabel, dragLabel, dragging, announcement, notice, disclaimer }: EditorPageProps) {
  const opening = editor === null && opened.length > 0
  const expanded = useDelayedFlag(opening, PANEL_DELAY)
  const wasExpanded = useRef(false)
  const done = opened.filter((item) => item.status === 'ready').length
  const reading = opened.some((item) => item.status === 'ready' || item.reading)

  // Recusado depois da espera: a área de abrir volta, e quem usa o teclado continua nela.
  useEffect(() => {
    const collapsed = wasExpanded.current && !expanded
    wasExpanded.current = expanded
    if (collapsed && editor === null && document.activeElement === document.body) pickerButton.current?.focus()
  }, [expanded, editor, pickerButton])

  /* Abre num instante: só o botão desligado. Demorou: a espera toma o lugar da área, na mesma altura. */
  const area = expanded ? (
    <OpeningStage
      title={opened.length > 1 ? `Abrindo ${input.noun.many}` : `Abrindo ${input.noun.female ? 'a' : 'o'} ${input.noun.one}`}
      subject={subjectOf(opened.map((item) => item.file.name), input.noun)}
      step={reading ? readingStep : 'Verificando o formato do arquivo'}
      parts={{ total: opened.length, done }}
    />
  ) : (
    <Dropzone
      category={media}
      buttonRef={pickerButton}
      accept={acceptFor(input)}
      onFiles={onFiles}
      buttonLabel={buttonLabel}
      dragLabel={dragLabel}
      disabled={opening}
      hint={opening ? 'Abrindo…' : inputHint(input)}
    />
  )

  return (
    <>
      {editor ?? (
        <>
          <title>{`${title} · Moldak`}</title>
          <ToolStage category={media} empty>
            <TopAppBar title={title} icon={icon} backTo={backTo} actions={<ToolMenuButton media={media} />} />
            <div className="mx-auto grid w-full max-w-editor gap-4 px-(--gutter) pt-4 pb-6">
              {!supported ? (
                <Alert variant="error" title="Navegador sem suporte" live={false}>
                  Este navegador não tem os recursos necessários para processar arquivos. Use uma versão recente do Chrome, Edge, Firefox ou Safari.
                </Alert>
              ) : (
                <>
                  {editor === null && !opening && notice}
                  {problems.length > 0 && (
                    <Alert variant="error" title="Não foi possível abrir">
                      <ul className="grid gap-1">
                        {problems.map((text) => (
                          <li key={text}>{text}</li>
                        ))}
                      </ul>
                    </Alert>
                  )}
                  {disclaimer ? (
                    // Com o celular deitado, o aviso vai para o lado da área de abrir: embaixo, ficaria fora da tela.
                    <div className="grid gap-4 pointer-coarse:short:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] pointer-coarse:short:items-center">
                      {area}
                      <div data-open-note="" className="grid max-w-160 gap-2 px-5 text-secondary text-wrap text-fg-muted pointer-coarse:short:px-0">
                        {disclaimer}
                      </div>
                    </div>
                  ) : (
                    area
                  )}
                </>
              )}
            </div>
          </ToolStage>
        </>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <PageDropOverlay active={dragging} label="Solte para abrir" />
    </>
  )
}
