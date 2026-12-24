import { ArrowLeftRight, Check, Download, FolderOpen, Lock, LockOpen, Plus, Scissors, Trash2, Upload } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { CATEGORIES, FEATURED_TOOLS, VIDEO_TOOLS } from '../app/tool-catalog'
import { Logo, LogoMark } from '../components/brand/Logo'
import { ActionBar } from '../components/layout/ActionBar'
import { Container } from '../components/layout/Container'
import { CATEGORY_ICONS } from '../components/layout/nav-items'
import { useOpenSearch } from '../components/layout/search-palette-context'
import { TopAppBar } from '../components/layout/TopAppBar'
import { TransitionLink } from '../components/layout/TransitionLink'
import { DownloadActions } from '../components/tool/DownloadActions'
import { Dropzone } from '../components/tool/Dropzone'
import { FileInfo } from '../components/tool/FileInfo'
import { FilePreview } from '../components/tool/FilePreview'
import { OpeningStage } from '../components/tool/OpeningStage'
import { OperationError } from '../components/tool/OperationError'
import { OperationPanel } from '../components/tool/OperationPanel'
import { ResultHeading } from '../components/tool/ResultHeading'
import { ResultSummary } from '../components/tool/ResultSummary'
import { ToolGrid } from '../components/tool/ToolGrid'
import { ToolList } from '../components/tool/ToolList'
import { ToolSearch } from '../components/tool/ToolSearch'
import { ToolTiles } from '../components/tool/ToolTiles'
import { Alert } from '../components/ui/Alert'
import { Badge } from '../components/ui/Badge'
import { BottomSheet } from '../components/ui/BottomSheet'
import { Button, IconButton } from '../components/ui/Button'
import { buttonClasses } from '../components/ui/button-classes'
import { Card } from '../components/ui/Card'
import { Chip } from '../components/ui/Chip'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { cx } from '../components/ui/cx'
import { EmptyState } from '../components/ui/EmptyState'
import { Icon } from '../components/ui/Icon'
import { Field } from '../components/ui/Field'
import { Input } from '../components/ui/Input'
import { MetaChips } from '../components/ui/MetaChips'
import { BusyNote } from '../components/ui/BusyNote'
import { ProgressBar } from '../components/ui/ProgressBar'
import { ProgressRing } from '../components/ui/ProgressRing'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Tabs } from '../components/ui/Tabs'
import { Skeleton } from '../components/ui/Skeleton'
import { Slider } from '../components/ui/Slider'
import { useToast } from '../components/ui/toast-context'
import { ToolIcon } from '../components/ui/ToolIcon'
import type { Operation } from '../core/operation'

const OPERATIONS: readonly Operation[] = [
  { id: 1, title: 'Comprimindo o vídeo', subject: 'video-familia.mp4', value: 0.68, hint: 'Faltam cerca de 30 s' },
  { id: 2, title: 'Comprimindo 3 de 5', subject: 'praia-ao-entardecer.jpg', value: 0.48, parts: { total: 5, done: 2 }, hint: 'Faltam cerca de 10 s' },
  { id: 3, title: 'Reparando o PDF', subject: 'contrato-assinado.pdf', hint: 'Tempo decorrido: 12 s' },
  { id: 4, title: 'Removendo o fundo', subject: 'retrato.png', stage: 'Baixando o modelo', value: 0.12 },
  { id: 5, title: 'Comprimindo o PDF', subject: 'catalogo-2026.pdf', value: 0.9, step: 'Compactando o arquivo' },
  { id: 6, title: 'Exportando', subject: '3 vídeos', value: 1 },
]

interface ColorToken {
  name: string
  /** Nome curto do guia de redesenho, quando diferente. */
  alias?: string
  value: string
}

const COLOR_GROUPS: Array<{ title: string; tokens: ColorToken[] }> = [
  {
    title: 'Superfícies',
    tokens: [
      { name: 'bg', value: '#0B0B0D' },
      { name: 'bg-subtle', value: '#111114' },
      { name: 'surface-1', value: '#18181C' },
      { name: 'surface-2', value: '#202025' },
      { name: 'surface-3', value: '#29292F' },
      { name: 'surface-hover', value: '#323239' },
      { name: 'border', value: 'branco 7%' },
      { name: 'border-strong', value: 'branco 12%' },
      { name: 'stroke', value: '#76767F' },
    ],
  },
  {
    title: 'Texto',
    tokens: [
      { name: 'fg', alias: 'text-1', value: '#F5F5F7' },
      { name: 'fg-muted', alias: 'text-2', value: '#A1A1AA' },
      { name: 'fg-subtle', alias: 'text-3', value: '#9B9BA3' },
    ],
  },
  {
    title: 'Acento (o roxo da marca) e marca',
    tokens: [
      { name: 'accent', value: '#A78BFA' },
      { name: 'accent-solid', value: '#A78BFA' },
      { name: 'primary', value: '#F5F5F7' },
      { name: 'accent-soft', value: 'acento 10%' },
      { name: 'brand-start', value: '#8B5CF6' },
      { name: 'brand-end', value: '#EC4899' },
    ],
  },
  {
    title: 'Categorias (só para identificar o tipo)',
    tokens: [
      { name: 'tone-image', alias: 'Imagens', value: '#A78BFA' },
      { name: 'tone-video', alias: 'Vídeos', value: '#38BDF8' },
      { name: 'tone-document', alias: 'PDF', value: '#F59E0B' },
      { name: 'tone-audio', alias: 'Áudio', value: '#34D399' },
      { name: 'tone-utility', alias: 'Utilitários', value: '#F5F5F7' },
    ],
  },
  {
    title: 'Estados',
    tokens: [
      { name: 'success', value: '#3DD68C' },
      { name: 'warning', value: '#F5B841' },
      { name: 'danger', value: '#FF5C5C' },
    ],
  },
]

const FORMAT_OPTIONS = [
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WEBP' },
] as const

type OutputFormat = (typeof FORMAT_OPTIONS)[number]['value']

const RADII = [
  { name: 'sm', value: '8 px', className: 'rounded-sm' },
  { name: 'md', value: '12 px', className: 'rounded-md' },
  { name: 'lg', value: '16 px', className: 'rounded-lg' },
  { name: 'xl', value: '20 px', className: 'rounded-xl' },
  { name: '2xl', value: '24 px', className: 'rounded-2xl' },
  { name: 'full', value: 'pílula', className: 'rounded-full' },
]

const DURATIONS = [
  { name: 'dur-1', value: '120 ms', use: 'toque' },
  { name: 'dur-2', value: '200 ms', use: 'troca de estado' },
  { name: 'dur-3', value: '320 ms', use: 'painéis' },
  { name: 'dur-4', value: '480 ms', use: 'máximo' },
]

const SAMPLE_FILE = new File(['Arquivo de exemplo da vitrine do Moldak.'], 'exemplo.txt', { type: 'text/plain' })

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="grid grid-cols-1 gap-4">
      <div className="grid gap-1">
        <h2 id={id} className="text-section">
          {title}
        </h2>
        {description && <p className="max-w-text text-secondary text-fg-muted">{description}</p>}
      </div>
      {children}
    </section>
  )
}

/** Área de soltar: o contorno fica no acento quando há um arquivo por cima. */
function DropTargetDemo() {
  const [over, setOver] = useState(false)
  return (
    <div
      data-dragover={over || undefined}
      onDragEnter={() => setOver(true)}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
      }}
      onDragOver={(event) => event.preventDefault()}
      className="drop-target grid min-h-56 place-items-center rounded-xl px-6 py-10 text-center"
    >
      <div className="grid justify-items-center gap-3">
        <span
          aria-hidden="true"
          className={cx(
            'grid size-14 place-items-center rounded-2xl ring-1 ring-accent/25 ring-inset transition-colors duration-(--dur-2)',
            over ? 'bg-accent-solid text-on-accent' : 'bg-accent-soft text-accent',
          )}
        >
          <Icon icon={Upload} size="lg" />
        </span>
        <p className="text-body font-medium">{over ? 'Solte para abrir' : 'Arraste um arquivo ou toque para abrir'}</p>
        <Button size="sm" aria-pressed={over} onClick={() => setOver((current) => !current)}>
          {over ? 'Tirar arquivo de cima' : 'Simular arquivo por cima'}
        </Button>
      </div>
    </div>
  )
}

/** Cada categoria: o ícone na cor dela (`data-tone`); botão, progresso e seleção continuam no roxo da marca. */
function ToneDemos() {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {CATEGORIES.map((category, index) => (
        <li key={category.id} data-tone={category.id} className="grid content-start gap-4 rounded-xl border border-border bg-surface-1 p-4">
          <span className="flex items-center gap-3">
            <ToolIcon icon={CATEGORY_ICONS[category.id]} tone={category.id} size="lg" />
            <span className="text-label font-semibold text-fg">{category.title}</span>
          </span>
          <ProgressBar label="Progresso" value={30 + index * 15} />
          <span className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm">
              Exportar
            </Button>
            <Chip selected>Escolhido</Chip>
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Pesquisa: o campo do Início e a paleta (Ctrl+Espaço) das outras telas. */
function SearchDemo() {
  const openSearch = useOpenSearch()
  return (
    <div className="grid gap-3">
      <ToolSearch />
      <p className="flex flex-wrap items-center gap-2 text-secondary text-fg-muted">
        Nas outras telas, a mesma pesquisa abre por cima com <kbd className="kbd">Ctrl</kbd>
        <kbd className="kbd">Espaço</kbd> ou pelo botão:
        <Button size="sm" onClick={openSearch}>
          Abrir a pesquisa
        </Button>
      </p>
    </div>
  )
}

function OverlayDemos() {
  const [sheet, setSheet] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [speed, setSpeed] = useState(100)
  const [applied, setApplied] = useState(100)
  const toast = useToast()

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="grid content-start gap-3">
        <h3 className="font-semibold">Bottom sheet</h3>
        <p className="text-secondary text-fg-muted">
          Sobe de baixo; fecha arrastando para baixo, no ✕, com Esc, tocando fora ou com o voltar do Android. O ✓ aplica.
        </p>
        <p className="text-secondary text-fg-muted tabular-nums">Velocidade aplicada: {(applied / 100).toFixed(2).replace('.', ',')}×</p>
        <Button onClick={() => setSheet(true)} className="justify-self-start">
          Abrir painel de velocidade
        </Button>
        <BottomSheet
          open={sheet}
          title="Velocidade"
          onClose={() => {
            setSpeed(applied)
            setSheet(false)
          }}
          onApply={() => {
            setApplied(speed)
            setSheet(false)
          }}
        >
          <Slider
            label="Velocidade"
            value={speed}
            onChange={setSpeed}
            min={25}
            max={400}
            step={25}
            resetTo={100}
            formatValue={(value) => `${(value / 100).toFixed(2).replace('.', ',')}×`}
            hint="Toque duas vezes na barra para voltar a 1×."
          />
        </BottomSheet>
      </Card>
      <Card className="grid content-start gap-3">
        <h3 className="font-semibold">Diálogo e avisos</h3>
        <p className="text-secondary text-fg-muted">Confirmação antes de perder algo; avisos que somem em 3 s.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="danger" icon={Trash2} onClick={() => setConfirm(true)}>
            Sair do editor
          </Button>
          <Button onClick={() => toast({ message: 'Pronto! Seu vídeo ficou 58% menor.', tone: 'success' })}>Aviso de sucesso</Button>
          <Button
            onClick={() =>
              toast({ message: 'Nova versão disponível', action: { label: 'Atualizar', onClick: () => toast({ message: 'Atualizado.' }) } })
            }
          >
            Aviso com ação
          </Button>
        </div>
        <ConfirmDialog
          open={confirm}
          title="Descartar edição?"
          description="As mudanças neste vídeo ainda não foram salvas."
          confirmLabel="Descartar"
          cancelLabel="Continuar editando"
          destructive
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false)
            toast({ message: 'Edição descartada.' })
          }}
        />
      </Card>
    </div>
  )
}

/**
 * Vitrine interna (/_design, fora da navegação): tokens e componentes num só lugar.
 * Regras de uso em docs/design-system.md.
 */
export function DesignPage() {
  const [tab, setTab] = useState<'layout' | 'border' | 'photos'>('layout')
  const [format, setFormat] = useState<OutputFormat>('webp')
  const [quality, setQuality] = useState(82)
  const [keepRatio, setKeepRatio] = useState(true)
  const [selection, setSelection] = useState('')
  const [loading, setLoading] = useState(false)

  return (
    <>
      <title>Design System · Moldak</title>
      <meta name="robots" content="noindex" />
      <TopAppBar title="Design System" backTo="/" />
      <Container className="grid grid-cols-1 gap-12 pt-4 pb-10 md:gap-14 md:pb-14">
        <header className="grid gap-2">
          <p className="max-w-text text-body text-fg-muted">
            Vitrine interna dos tokens e componentes do Moldak, fora da navegação. Regras de uso em docs/design-system.md.
          </p>
        </header>

        <Section title="Marca">
          <Card className="flex flex-wrap items-end gap-6">
            <LogoMark className="size-24" />
            <LogoMark className="size-16" />
            <LogoMark className="size-8" />
            <Logo />
            <Logo size="sm" />
          </Card>
        </Section>

        <Section title="Cores" description="Fundo quase preto (ou, no tema claro, superfícies brancas sobre cinza-claro), cinzas em camadas e o roxo da marca na ação principal, na seleção, no progresso e no foco. Cada categoria tem uma cor só para identificar o tipo: ícones, o ponto da navegação e o brilho dos cartões.">
          <div className="grid gap-6">
            {COLOR_GROUPS.map((group) => (
              <div key={group.title} className="grid gap-2">
                <h3 className="text-caption text-fg-muted">{group.title}</h3>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
                  {group.tokens.map((token) => (
                    <li key={token.name} className="overflow-hidden rounded-md border border-border bg-surface-1">
                      <div className="h-14 border-b border-border" style={{ background: `var(--color-${token.name})` }} />
                      <div className="grid px-3 py-2 text-caption">
                        <span className="text-fg">{token.name}</span>
                        <span className="text-fg-subtle tabular-nums">{token.alias ? `${token.alias} · ${token.value}` : token.value}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Tipografia" description="Uma família só (Inter): a hierarquia vem do tamanho e do peso. Números sempre tabulares. Mínimo de 12 px.">
          <Card className="grid gap-5">
            <div className="grid gap-1">
              <p className="text-display">Política de privacidade</p>
              <p className="text-caption text-fg-subtle">Título dos Termos e da Privacidade e o tempo do Gravar áudio, Inter 700, de 28 a 38 px</p>
            </div>
            <div className="grid gap-1">
              <p className="text-title">Vídeos</p>
              <p className="text-caption text-fg-subtle">Título de página (o Início e as categorias), Inter 700, de 26 a 32 px</p>
            </div>
            <div className="grid gap-1">
              <p className="text-section">Ferramentas de vídeo</p>
              <p className="text-caption text-fg-subtle">Título de seção, Inter 600, 18 px</p>
            </div>
            <div className="grid gap-1">
              <p className="max-w-text text-body">Escolha um vídeo para começar. Tudo é feito no seu aparelho.</p>
              <p className="text-caption text-fg-subtle">Corpo, Inter 400, 16 px</p>
            </div>
            <div className="grid gap-1">
              <p className="text-secondary text-fg-muted">Arquivo menor, mesma aparência.</p>
              <p className="text-caption text-fg-subtle">Secundário, 14 px</p>
            </div>
            <div className="grid gap-1">
              <p className="text-caption">Legenda e rótulo, 13 px, 500</p>
            </div>
            <div className="grid gap-1">
              <p className="text-body font-medium tabular-nums">00:06,2 / 00:13,4 · 1080 × 1920 · 22,4 MB · −58%</p>
              <p className="text-caption text-fg-subtle">Números e tempos com algarismos tabulares</p>
            </div>
          </Card>
        </Section>

        <Section title="Raios, sombras e movimento">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="grid content-start gap-3">
              <h3 className="text-caption text-fg-muted">Raios</h3>
              <ul className="flex flex-wrap gap-3">
                {RADII.map((radius) => (
                  <li key={radius.name} className="grid justify-items-center gap-1 text-caption text-fg-muted">
                    <span className={cx('size-12 border border-border-strong bg-surface-3', radius.className)} />
                    {radius.name} · {radius.value}
                  </li>
                ))}
              </ul>
            </Card>
            <Card className="grid content-start gap-3">
              <h3 className="text-caption text-fg-muted">Sombras</h3>
              <div className="grid grid-cols-2 gap-3 text-caption text-fg-muted">
                <div className="grid h-16 place-items-center rounded-md bg-surface-2 shadow-1">shadow-1</div>
                <div className="grid h-16 place-items-center rounded-md bg-surface-2 shadow-2">shadow-2</div>
                <div className="grid h-16 place-items-center rounded-md bg-surface-2 shadow-3">shadow-3</div>
                <div className="grid h-16 place-items-center rounded-md bg-surface-2 shadow-lift">shadow-lift</div>
              </div>
            </Card>
            <Card className="grid content-start gap-3">
              <h3 className="text-caption text-fg-muted">Durações (nada acima de 500 ms)</h3>
              <ul className="grid gap-1 text-caption text-fg-muted tabular-nums">
                {DURATIONS.map((duration) => (
                  <li key={duration.name} className="flex justify-between gap-3">
                    <span className="text-fg">{duration.name}</span>
                    <span>
                      {duration.value} · {duration.use}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </Section>

        <Section title="Botões" description="Alturas de 36, 44 e 52 px. Desligado fica com 40% de opacidade e cursor de proibido.">
          <Card className="grid gap-5">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" icon={ArrowLeftRight}>
                Converter
              </Button>
              <Button icon={Plus}>Adicionar arquivos</Button>
              <Button variant="ghost">Limpar</Button>
              <Button variant="danger" icon={Trash2}>
                Remover todos
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" size="sm">
                Pequeno · 36
              </Button>
              <Button variant="primary">Médio · 44</Button>
              <Button variant="primary" size="lg">
                Grande · 52
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" disabled>
                Salvar vídeo
              </Button>
              <Button variant="primary" loading={loading} icon={Download} onClick={() => setLoading(true)}>
                Exportar
              </Button>
              <Button loading={loading} onClick={() => setLoading(true)}>
                Comprimir
              </Button>
              {loading && (
                <Button variant="ghost" size="sm" onClick={() => setLoading(false)}>
                  Parar carregamento
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <IconButton icon={Scissors} label="Dividir" shortcut="S" />
              <IconButton icon={Trash2} label="Excluir trecho" shortcut="Delete" />
              <IconButton icon={FolderOpen} label="Abrir arquivo" variant="secondary" />
              <IconButton
                icon={keepRatio ? Lock : LockOpen}
                label="Manter proporção"
                variant="secondary"
                aria-pressed={keepRatio}
                onClick={() => setKeepRatio((current) => !current)}
              />
              <span className="text-caption text-fg-subtle">Com mouse, passe o ponteiro para ver a dica com o atalho.</span>
            </div>
          </Card>
        </Section>

        <Section title="Chips, selos e dados do arquivo">
          <Card className="grid gap-5">
            <div className="flex flex-wrap gap-2">
              <Chip selected>Todas</Chip>
              <Chip>Vídeo</Chip>
              <Chip>Imagem</Chip>
              <Chip disabled>Indisponível</Chip>
            </div>
            <MetaChips
              items={[
                { label: 'Formato', value: 'MP4' },
                { label: 'Resolução', value: '1080 × 1920' },
                { label: 'Duração', value: '0:42' },
                { label: 'Tamanho', value: '22,4 MB' },
              ]}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Original</Badge>
              <Badge variant="accent">Recomendado</Badge>
              <Badge variant="success" icon={Check}>
                Pronto
              </Badge>
              <Badge variant="warning">Arquivo grande</Badge>
              <Badge variant="danger">Erro</Badge>
            </div>
          </Card>
        </Section>

        <Section title="Tons das categorias" description="Os mesmos componentes em cada categoria: o ícone fica na cor dela; botão, progresso e seleção continuam roxos.">
          <ToneDemos />
        </Section>

        <Section title="Pesquisa" description="Sugestões enquanto digita, separadas por categoria; setas escolhem, Enter abre, Esc limpa.">
          <SearchDemo />
        </Section>

        <Section title="Cartões de ferramenta" description="As ferramentas das páginas de categoria no computador: ícone na cor da categoria, nome e o que faz, em vidro.">
          <ToolGrid tools={FEATURED_TOOLS.slice(2, 6)} label="Exemplo de cartões de ferramenta" />
        </Section>

        <Section title="Lista de ferramentas" description="Lista agrupada, como nos apps do sistema: ícone na cor da categoria, nome, o que faz e a seta.">
          <div className="grid gap-4 md:grid-cols-2">
            <ToolList tools={VIDEO_TOOLS.slice(0, 3)} label="Exemplo de lista de ferramentas" />
            <Card className="grid content-start gap-2">
              <span className="text-label text-fg">Cartão</span>
              <span className="text-secondary text-fg-muted">Superfície plana com borda hairline; sombra só quando sobe sob o ponteiro.</span>
            </Card>
          </div>
        </Section>

        <Section title="Ferramentas compactas" description="Só o ícone e o nome, dentro de um painel: os grupos de PDF e documentos no computador.">
          <div className="tone-panel p-2">
            <ToolTiles tools={VIDEO_TOOLS.slice(0, 6)} className="sm:grid-cols-2" />
          </div>
        </Section>

        <Section title="Casco dos editores" description="Barra com desfazer, refazer, original e exportar; grupos; prévia; linha do tempo. Ocupa a tela toda, então fica em uma página própria.">
          <TransitionLink to="/_design/editor" className={buttonClasses({ className: 'justify-self-start' })}>
            Abrir o editor de exemplo
          </TransitionLink>
        </Section>

        <Section title="Controles de opção">
          <Card className="grid gap-5">
            <Tabs
              label="Opções de exemplo"
              value={tab}
              onChange={setTab}
              items={[
                { value: 'layout', label: 'Layout', content: <p className="text-secondary text-fg-muted">Abas: o texto e um traço do acento embaixo da aberta. As setas trocam de aba.</p> },
                { value: 'border', label: 'Borda', content: <p className="text-secondary text-fg-muted">Cada aba mostra só o próprio painel.</p> },
                { value: 'photos', label: 'Fotos', content: <p className="text-secondary text-fg-muted">Use para agrupar opções de uma mesma tela.</p> },
              ]}
            />
            <SegmentedControl label="Converter para" options={FORMAT_OPTIONS} value={format} onChange={setFormat} />
            <Slider
              label="Qualidade"
              value={quality}
              onChange={setQuality}
              min={10}
              max={100}
              resetTo={82}
              formatValue={(value) => `${value}%`}
              hint="Toque duas vezes na barra para voltar ao padrão (82%)."
            />
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
              <Field label="Largura">{(control) => <Input {...control} inputMode="numeric" defaultValue="1920" unit="px" />}</Field>
              <IconButton
                icon={keepRatio ? Lock : LockOpen}
                label="Manter proporção das medidas"
                variant="secondary"
                aria-pressed={keepRatio}
                onClick={() => setKeepRatio((current) => !current)}
              />
              <Field label="Altura">{(control) => <Input {...control} inputMode="numeric" defaultValue="1080" unit="px" />}</Field>
            </div>
            <Field label="Nome do arquivo" error="Use apenas letras, números, hífen e sublinhado." hint="A extensão é adicionada automaticamente.">
              {(control) => <Input {...control} defaultValue="minha foto?" />}
            </Field>
          </Card>
        </Section>

        <Section title="Abrir arquivo" description="Superfície com borda e um brilho do tom no alto; com o arquivo por cima, o contorno fica no acento.">
          <DropTargetDemo />
        </Section>

        <Section title="Operação em andamento" description="O painel de progresso, igual em todas as ferramentas: com porcentagem, em lote, sem número de verdade, finalizando, pronto e com erro.">
          <div className="grid gap-4 sm:grid-cols-2">
            {OPERATIONS.map((operation) => (
              <Card key={operation.id}>
                <OperationPanel operation={operation} onCancel={() => {}} />
              </Card>
            ))}
            <Card className="grid content-start gap-4">
              <ResultHeading title="Vídeo comprimido" fileName="video-familia-comprimido.mp4" />
              <ResultSummary beforeBytes={48_200_000} afterBytes={17_900_000} />
            </Card>
            <Card>
              <OperationError onRetry={() => {}}>O processamento foi interrompido, possivelmente por falta de memória. Tente com um arquivo menor.</OperationError>
            </Card>
          </div>
          <div className="desk-stage mt-4">
            <OpeningStage title="Abrindo o vídeo" subject="video-familia.mp4" step="Lendo a duração, as medidas e o áudio" />
          </div>
        </Section>

        <Section title="Progresso e carregamento">
          <Card className="grid gap-5">
            <ProgressBar label="Codificando vídeo…" value={64} />
            <ProgressBar label="Preparando arquivos" />
            <div className="flex flex-wrap items-center gap-4">
              <BusyNote>Abrindo a prévia…</BusyNote>
              <Button variant="primary" loading>
                Baixar
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <ProgressRing label="Exportando" value={42} />
              <ProgressRing label="Abrindo o vídeo" />
              <div className="grid flex-1 gap-2">
                <Skeleton className="h-16 w-full" />
                <div className="flex gap-1">
                  {Array.from({ length: 6 }, (_, index) => (
                    <Skeleton key={index} className="h-12 flex-1 rounded-sm" />
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </Section>

        <Section title="Mensagens e vazio">
          <Card className="grid gap-4">
            <Alert variant="error" title="Não foi possível abrir este arquivo" live={false}>
              Aceitamos MP4, MOV e WEBM.
            </Alert>
            <Alert variant="warning" title="A transparência será perdida" live={false}>
              JPG não tem transparência. As áreas transparentes ficarão brancas.
            </Alert>
            <Alert variant="success" title="3 imagens convertidas" live={false}>
              Os arquivos estão prontos para baixar.
            </Alert>
            <Alert variant="info" title="Processamento local" live={false}>
              O arquivo é processado no seu aparelho e não é enviado para nenhum servidor.
            </Alert>
            <EmptyState
              icon={FolderOpen}
              title="Escolha um vídeo para começar"
              description="MP4, MOV ou WEBM."
              action={<Button variant="primary">Abrir vídeo</Button>}
            />
          </Card>
        </Section>

        <Section title="Painéis e diálogos">
          <OverlayDemos />
        </Section>

        <Section title="Componentes de ferramenta">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="desk-stage grid gap-2 lg:col-span-2">
              <Dropzone
                category="image"
                accept="image/jpeg,image/png,image/webp"
                buttonLabel="Selecionar imagens"
                dragLabel="Arraste imagens para cá"
                hint="JPG, PNG ou WEBP, várias de uma vez."
                onFiles={(files) =>
                  setSelection(`${files.length} ${files.length === 1 ? 'arquivo selecionado' : 'arquivos selecionados'}.`)
                }
              />
              <p role="status" className="text-sm text-fg-muted">
                {selection}
              </p>
            </div>
            <Card className="grid gap-4">
              <FilePreview src="/icons/icon-512.png" alt="Pré-visualização de icon-512.png, 512 por 512" />
              <FileInfo name="icon-512.png" format="png" width={512} height={512} sizeBytes={9_656} />
            </Card>
            <Card className="grid gap-4">
              <ResultHeading level={3} title="Imagem comprimida" fileName="foto-comprimida.jpg" />
              <ResultSummary beforeBytes={9_017_753} afterBytes={1_992_294} />
              <ResultSummary beforeBytes={1_000_000} afterBytes={1_120_000} />
              <DownloadActions getFiles={() => [SAMPLE_FILE]} downloadLabel="Baixar exemplo" />
            </Card>
          </div>
          <ActionBar>
            <Button variant="primary" size="lg" block>
              Converter
            </Button>
          </ActionBar>
        </Section>
      </Container>
    </>
  )
}
