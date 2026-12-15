import { useUsedTools } from '../app/recent-tools'
import { PageDropOverlay } from '../components/tool/PageDropOverlay'
import { usePageFileDrop } from '../components/tool/usePageFileDrop'
import { usePasteFiles } from '../components/tool/usePasteFiles'
import { Alert } from '../components/ui/Alert'
import { useMediaQuery } from '../components/ui/useMediaQuery'
import { FileActionSheet } from '../features/open/FileActionSheet'
import { useOpenMedia } from '../features/open/useOpenMedia'
import { DesktopHome } from './home/DesktopHome'
import { PhoneHome } from './home/PhoneHome'

/** A partir daqui (o `md` do Tailwind, 768 px), o Início do computador. */
const WIDE = '(min-width: 48rem)'

/**
 * Início. No celular, as ferramentas como aplicativos (`PhoneHome`); a partir de 768 px, o título, a área de soltar,
 * as categorias e os destaques (`DesktopHome`), como o usuário pediu em 14/12/2026. Os dois mostram as ferramentas
 * da própria pessoa neste aparelho, e soltar e colar valem em qualquer ponto da página.
 */
export function HomePage() {
  const { opened, error, open, close } = useOpenMedia()
  const dragging = usePageFileDrop(open, true)
  usePasteFiles(open, true)
  const { recent, frequent } = useUsedTools()
  const wide = useMediaQuery(WIDE)
  // As que a pessoa mais abre, depois as últimas: tudo deste aparelho, nada inventado.
  const personal = [...new Set([...frequent, ...recent])]
  const alert = error && (
    <Alert variant="error" title="Não deu para abrir">
      {error}
    </Alert>
  )

  return (
    <>
      <title>Media Tools · Ferramentas para imagens, vídeos, PDF e áudio</title>
      <div className="relative isolate">
        <div aria-hidden="true" className="stage-light" />
        {wide ? (
          <DesktopHome personal={personal} alert={alert} onFiles={open} dragging={dragging} />
        ) : (
          <PhoneHome personal={personal} alert={alert} onFiles={open} />
        )}
      </div>

      <FileActionSheet opened={opened} onClose={close} onChooseAnother={open} />
      <PageDropOverlay active={dragging} />
    </>
  )
}
