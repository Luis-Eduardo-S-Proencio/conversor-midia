import { useUsedTools } from '../app/recent-tools'
import { PhoneStage } from '../components/layout/PhoneStage'
import { PageDropOverlay } from '../components/tool/PageDropOverlay'
import { usePageFileDrop } from '../components/tool/usePageFileDrop'
import { usePasteFiles } from '../components/tool/usePasteFiles'
import { Alert } from '../components/ui/Alert'
import { useMediaQuery } from '../components/ui/useMediaQuery'
import { FileActionSheet } from '../features/open/FileActionSheet'
import { useOpenMedia } from '../features/open/useOpenMedia'
import { DesktopHome } from './home/DesktopHome'
import { PHONE_HOME } from './home/home-layout'
import { PhoneHome } from './home/PhoneHome'

/**
 * Início. No celular, as ferramentas como aplicativos (`PhoneHome`); no computador, mesmo com a janela estreita, e no
 * tablet, o painel central, as categorias e os destaques (`DesktopHome`), sobre a luz das imagens, parada (regra em
 * `home-layout.ts`). O do computador mostra as ferramentas da própria pessoa neste aparelho; nos dois, soltar e
 * colar valem em qualquer ponto da página.
 */
export function HomePage() {
  const { opened, error, open, close } = useOpenMedia()
  const dragging = usePageFileDrop(open, true)
  usePasteFiles(open, true)
  const { recent, frequent } = useUsedTools()
  const phone = useMediaQuery(PHONE_HOME)
  // As que a pessoa mais abre, depois as últimas: tudo deste aparelho, nada inventado.
  const personal = [...new Set([...frequent, ...recent])]
  const alert = error && (
    <Alert variant="error" title="Não foi possível abrir">
      {error}
    </Alert>
  )

  return (
    <>
      <title>Moldak · Ferramentas para imagens, vídeos, PDF e áudio</title>
      {phone ? (
        <PhoneStage>
          <PhoneHome alert={alert} onFiles={open} />
        </PhoneStage>
      ) : (
        <div className="ambient-stage desk-stage">
          <div aria-hidden="true" className="ambient" />
          <DesktopHome personal={personal} alert={alert} onFiles={open} dragging={dragging} />
        </div>
      )}

      <FileActionSheet opened={opened} onClose={close} onChooseAnother={open} />
      <PageDropOverlay active={dragging} />
    </>
  )
}
