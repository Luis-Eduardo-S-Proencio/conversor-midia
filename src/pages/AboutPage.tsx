import { HardDrive, MonitorSmartphone, Share2, Trash2, UserRoundX, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { clearUsedTools } from '../app/recent-tools'
import { LogoMark } from '../components/brand/Logo'
import { Container } from '../components/layout/Container'
import { appUrl, shareApp } from '../components/layout/share-app'
import { TopAppBar } from '../components/layout/TopAppBar'
import { TransitionLink } from '../components/layout/TransitionLink'
import { Accordion, type AccordionItem } from '../components/ui/Accordion'
import { Button } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Icon } from '../components/ui/Icon'
import { useToast } from '../components/ui/toast-context'
import { AUDIO_KINDS, FILE_KINDS, IMAGE_KINDS, type FileKind } from '../core/file-kind'
import { COLLAGE_LIMITS } from '../core/image/collage'
import { OUTPUT_FORMATS, OUTPUT_FORMAT_INFO } from '../core/image/formats'
import { IMAGE_LIMITS } from '../core/image/inspect'
import { AUDIO_FORMATS } from '../core/video/audio'
import { VIDEO_FORMATS } from '../core/video/formats'
import { MAX_GIF_SECONDS } from '../core/video/gif'
import { clearDrafts } from '../features/shared/drafts'
import { LEGAL_LINK } from './legal/LegalDocument'

/** "JPG, PNG e WEBP": lista em português, para ler como frase. */
function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} e ${items.at(-1)}`
}

const kindNames = (kinds: readonly FileKind[]) => joinList(kinds.map((kind) => FILE_KINDS[kind].label))
const labels = (formats: Record<string, { label: string }>) => Object.values(formats).map((format) => format.label)

const PRIVACY: ReadonlyArray<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: MonitorSmartphone,
    title: 'Feito no seu aparelho',
    text: 'Fotos, vídeos, áudios e documentos são abertos e processados pelo próprio navegador. Nenhum arquivo é enviado a servidores.',
  },
  {
    icon: HardDrive,
    title: 'O que fica neste navegador',
    text: 'Ao fechar a página, os arquivos abertos são descartados, com uma exceção: o rascunho do Editar imagem, com as fotos em edição, que é apagado quando você sai do editor ou, se não voltar, na primeira visita ao site depois de 3 dias. A lista das ferramentas que você abriu fica até ser apagada. Nada disso é enviado.',
  },
  { icon: UserRoundX, title: 'Sem conta', text: 'Não é necessário cadastro nem login.' },
]

// Formatos e limites vêm do núcleo: a página acompanha o que as ferramentas realmente aceitam.
const FORMATS: ReadonlyArray<{ subject: string; value: string }> = [
  { subject: 'Fotos abertas', value: kindNames(IMAGE_KINDS) },
  { subject: 'Fotos salvas', value: joinList(OUTPUT_FORMATS.map((format) => OUTPUT_FORMAT_INFO[format].label)) },
  { subject: 'Vídeos abertos', value: joinList(labels(VIDEO_FORMATS)) },
  { subject: 'Vídeos salvos', value: joinList([...labels(VIDEO_FORMATS), 'GIF']) },
  { subject: 'Áudio do vídeo', value: joinList(labels(AUDIO_FORMATS)) },
  { subject: 'Áudio aberto', value: kindNames(AUDIO_KINDS) },
  { subject: 'Áudio salvo', value: 'MP3, WAV, M4A e OGG' },
  { subject: 'Documentos abertos', value: 'PDF, Word (DOC e DOCX), Excel (XLS e XLSX) e PowerPoint (PPT e PPTX)' },
  { subject: 'Documentos salvos', value: 'PDF, Word, Excel, PowerPoint, CSV, TXT e imagens' },
]

const LIMITS: ReadonlyArray<{ subject: string; value: string }> = [
  { subject: 'Tamanho e quantidade', value: 'sem limite: depende da memória do aparelho' },
  { subject: 'Foto', value: `até ${Math.floor(IMAGE_LIMITS.maxPixels / 1_000_000)} megapixels, o máximo suportado pelos navegadores` },
  { subject: 'GIF', value: `até ${MAX_GIF_SECONDS} segundos de vídeo` },
  { subject: 'Colagem', value: `de ${COLLAGE_LIMITS.minPhotos} a ${COLLAGE_LIMITS.maxPhotos} fotos` },
]

const FAQ: readonly AccordionItem[] = [
  {
    id: 'servidor',
    title: 'Meus arquivos vão para algum servidor?',
    content: (
      <p>
        Não. O Moldak abre e processa fotos, vídeos, áudios e documentos no próprio navegador, no seu aparelho. Nenhum
        arquivo é enviado, nem as senhas dos PDFs, e o reconhecimento de texto escaneado (OCR) também ocorre no aparelho. Ao fechar a página,
        os arquivos são descartados; apenas o rascunho do Editar imagem fica guardado, neste navegador, para você não perder a edição.
      </p>
    ),
  },
  {
    id: 'demora',
    title: 'Por que meu vídeo demora?',
    content: (
      <p>
        Comprimir, converter ou recortar recodifica o vídeo quadro a quadro, com o processador do seu aparelho. Vídeos longos ou em
        alta resolução levam mais tempo, principalmente no celular. Cortar um trecho e converter entre MP4 e MOV costumam ser
        rápidos, porque o vídeo é copiado sem recodificação.
      </p>
    ),
  },
  {
    id: 'igual',
    title: 'A conversão de PDF para Word, Excel ou PowerPoint fica idêntica?',
    content: (
      <p>
        Nem sempre. O PDF armazena letras em posições, e não parágrafos ou tabelas: eles são deduzidos para que o documento fique editável.
        Textos e tabelas comuns são convertidos corretamente; páginas com layout complexo podem exigir ajustes, e cada ferramenta avisa o que não foi
        incluído. Confira o resultado antes de usar.
      </p>
    ),
  },
  {
    id: 'fundo',
    title: 'Remover fundo e Melhorar imagem usam inteligência artificial?',
    content: (
      <p>
        Remover fundo, sim, no modo padrão: um modelo de inteligência artificial identifica o objeto principal da foto, com qualquer fundo,
        e é executado no seu aparelho (ele é baixado uma vez, após a sua confirmação, e a foto não é enviada). A outra opção, Fundo liso, remove
        uma cor, sem baixar nada. Melhorar imagem usa inteligência artificial na opção padrão em computadores e tablets (em celulares, o processamento
        é por cálculo, porque os modelos são pesados demais para eles): um modelo para fotos e outro para desenhos, logos e textos removem o
        ruído, firmam os contornos e recriam os detalhes finos, que podem não corresponder exatamente aos originais. A opção Cálculo
        não usa inteligência artificial: apenas realça e limpa o que já existe na imagem.
      </p>
    ),
  },
  {
    id: 'instalar',
    title: 'Como instalar no celular ou no computador?',
    content: (
      <p>
        Toque no menu, no canto superior do Início, e depois em Instalar app. Quando o navegador não abre a instalação automaticamente, o
        próprio menu exibe o passo a passo para o seu aparelho.
      </p>
    ),
  },
]

/** Seção com título e o conteúdo num grupo; o título aceita âncora (ex.: /sobre#privacidade). */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-3">
      {/* tabIndex -1: links com âncora levam o foco até aqui, e o leitor de tela começa pela seção pedida. */}
      <h2 id={id} tabIndex={-1} className="text-section text-fg focus:outline-none">
        {title}
      </h2>
      {children}
    </section>
  )
}

const GROUP = 'overflow-hidden rounded-lg border border-border bg-surface-1'

/** Linhas de nome e valor (formatos, limites), com divisores. */
function FactList({ rows }: { rows: ReadonlyArray<{ subject: string; value: string }> }) {
  return (
    <dl className={`${GROUP} divide-y divide-border`}>
      {rows.map((row) => (
        <div key={row.subject} className="grid gap-0.5 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
          <dt className="text-secondary text-fg-muted">{row.subject}</dt>
          <dd className="text-secondary font-medium text-fg tabular-nums">{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Compartilhar o endereço do app (folha do sistema; sem ela, copia o link). */
function ShareButton() {
  const toast = useToast()

  async function share() {
    const outcome = await shareApp()
    if (outcome === 'copied') toast({ message: 'Link copiado.', tone: 'success' })
    if (outcome === 'failed') toast({ message: `Endereço do app: ${appUrl()}` })
  }

  return (
    <Button icon={Share2} onClick={() => void share()}>
      Compartilhar
    </Button>
  )
}

/** Apaga o que este navegador guarda do uso da pessoa: os rascunhos do Editar imagem e a lista de ferramentas abertas. */
function EraseButton() {
  const toast = useToast()
  const [asking, setAsking] = useState(false)

  async function erase() {
    setAsking(false)
    const cleared = clearUsedTools()
    try {
      const { kept } = await clearDrafts()
      if (!cleared) toast({ message: 'Não foi possível apagar o histórico neste navegador.', tone: 'danger' })
      else if (kept > 0) toast({ message: 'Histórico apagado. O rascunho aberto em outra aba foi mantido: feche o Editar imagem nela e tente novamente.' })
      else toast({ message: 'Rascunho e histórico apagados.', tone: 'success' })
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Rascunho:', error)
      toast({ message: 'Não foi possível apagar o rascunho. Apague os dados do site nas configurações do navegador.', tone: 'danger' })
    }
  }

  return (
    <>
      <Button variant="secondary" icon={Trash2} onClick={() => setAsking(true)} className="justify-self-start">
        Apagar rascunho e histórico
      </Button>
      <ConfirmDialog
        open={asking}
        title="Apagar rascunho e histórico?"
        description="As fotos e a edição não concluída do Editar imagem e a lista das ferramentas que você abriu serão apagadas deste navegador. Não é possível desfazer."
        confirmLabel="Apagar"
        cancelLabel="Cancelar"
        destructive
        onConfirm={() => void erase()}
        onCancel={() => setAsking(false)}
      />
    </>
  )
}

/**
 * Sobre: o app (ícone, nome, versão e compartilhar), privacidade, formatos, limites e perguntas
 * frequentes, numa coluna. Carregada sob demanda (os formatos e os limites vêm de `core/`).
 */
export function AboutPage() {
  return (
    <>
      <title>Sobre · Moldak</title>
      <TopAppBar title="Sobre" backTo="/" />
      <Container className="pt-4 pb-14 md:pt-8">
        <div className="mx-auto grid max-w-3xl gap-10">
          <header className="grid justify-items-start gap-4">
            <div className="flex items-center gap-4">
              <LogoMark className="size-16" />
              <div className="grid gap-0.5">
                <p className="text-title text-fg">Moldak</p>
                <p className="text-secondary text-fg-subtle tabular-nums">{`Versão ${__APP_VERSION__}`}</p>
              </div>
            </div>
            <p className="max-w-text text-body text-fg-muted">
              Ferramentas para imagens, vídeos, PDF, documentos e áudio, no seu aparelho, sem enviar nada e sem criar conta.
            </p>
            <ShareButton />
          </header>

          <Section id="privacidade" title="Privacidade">
            <ul className={`${GROUP} divide-y divide-border`}>
              {PRIVACY.map((item) => (
                <li key={item.title} className="flex gap-3.5 px-4 py-4">
                  <Icon icon={item.icon} className="mt-0.5 text-fg-muted" />
                  <div className="grid gap-0.5">
                    <h3 className="text-label text-fg">{item.title}</h3>
                    <p className="text-secondary text-fg-muted">{item.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-secondary text-fg-subtle">
              O navegador também guarda o tema escolhido, uma cópia dos arquivos do site e os modelos de inteligência artificial que você baixou. A
              lista completa está na{' '}
              <TransitionLink to="/privacidade" className={LEGAL_LINK}>
                Política de privacidade
              </TransitionLink>
              .
            </p>
            <EraseButton />
          </Section>

          <Section id="formatos" title="Formatos">
            <FactList rows={FORMATS} />
          </Section>

          <Section id="limites" title="Limites">
            <FactList rows={LIMITS} />
            <p className="text-secondary text-fg-subtle">
              Como o trabalho acontece no seu aparelho, arquivos muito grandes demoram mais e, se a memória acabar, o navegador
              pode recarregar a página sem aviso, principalmente em celulares.
            </p>
          </Section>

          <Section id="perguntas" title="Perguntas frequentes">
            <Accordion items={FAQ} className={`${GROUP} divide-y divide-border`} />
          </Section>
        </div>
      </Container>
    </>
  )
}
