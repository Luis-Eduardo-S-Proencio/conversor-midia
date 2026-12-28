import { AlignCenter, AlignLeft, AlignRight, ArrowLeftToLine, ArrowRightToLine, Check, Copy, Trash2, Type } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type Ref } from 'react'
import { Button, IconButton } from '../../../components/ui/Button'
import { ChoiceGrid } from '../../../components/ui/ChoiceGrid'
import { CopyPasteChip } from '../../../components/ui/CopyPasteChip'
import { DockChip, DockOption, DockSelection } from '../../../components/ui/dock'
import { useDock } from '../../../components/ui/dock-context'
import { Icon } from '../../../components/ui/Icon'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Slider } from '../../../components/ui/Slider'
import { Tabs } from '../../../components/ui/Tabs'
import { formatTime } from '../../../core/video/time'
import { ensureTextFont } from '../../shared/text-fonts'
import {
  TEXT_COLORS,
  TEXT_FONTS,
  TEXT_LIMITS,
  TEXT_STYLES,
  canvasMeasure,
  drawText,
  layoutText,
  type TextAlign,
  type TextCanvas,
  type TextFontId,
  type TextStyleId,
  type VideoText,
} from '../../../core/video/text'

type PanelTab = 'style' | 'font' | 'color' | 'adjust'

/** O controle de tamanho vai de 0 a 100; o texto, do menor ao maior tamanho permitido. */
const toSlider = (size: number) => Math.round(((size - TEXT_LIMITS.minSize) / (TEXT_LIMITS.maxSize - TEXT_LIMITS.minSize)) * 100)
const fromSlider = (value: number) => TEXT_LIMITS.minSize + (value / 100) * (TEXT_LIMITS.maxSize - TEXT_LIMITS.minSize)

/**
 * Texto: abre um texto novo no ponto da linha. Igual aos vizinhos (Dividir, Excluir, Congelar): ícone e nome, que
 * no celular fica só para o leitor de tela. O nome acessível diz a ação e contém o nome visível (WCAG 2.5.3).
 */
export function TextButton(props: Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <Button icon={Type} aria-label="Adicionar texto" className="max-sm:px-3 short:max-lg:px-3" {...props}>
      <span className="max-sm:sr-only short:max-lg:sr-only">Texto</span>
    </Button>
  )
}

/** Miniatura de um estilo: "Aa" desenhado pelas mesmas funções do vídeo, na cor escolhida. */
function StylePreview({ style, color, font }: { style: TextStyleId; color: string; font?: TextFontId }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const width = 88 * ratio
    const height = 52 * ratio
    element.width = width
    element.height = height
    const sample: VideoText = { id: 0, text: 'Aa', style, font, color, size: 0.1, align: 'center', x: 0.5, y: 0.5, start: 0, end: 1 }
    const target = context as unknown as TextCanvas
    const draw = () => {
      context.clearRect(0, 0, width, height)
      drawText(target, sample, layoutText(sample, { width, height }, canvasMeasure(target), { fontSize: 22 * ratio }))
    }
    draw()
    // Com a fonte carregada, desenha de novo (a primeira vez pode sair na do sistema).
    let alive = true
    ensureTextFont(font).then(
      () => alive && draw(),
      (error: unknown) => {
        if (import.meta.env.DEV) console.error(error) // sem a fonte, a miniatura fica na do sistema
      },
    )
    return () => {
      alive = false
    }
  }, [style, color, font])
  return <canvas ref={canvas} aria-hidden="true" className="h-[52px] w-[88px] max-w-full" />
}

const TILE =
  'grid min-h-11 place-items-center overflow-hidden rounded-md border bg-stroke p-0.5 transition-colors duration-(--dur-2) ' +
  'border-border hover:pointer-fine:border-border-strong aria-checked:border-accent aria-checked:ring-2 aria-checked:ring-accent/40 forced-colors:aria-checked:outline'

const SWATCH =
  'grid size-11 justify-self-center place-items-center rounded-full transition-shadow duration-(--dur-2) ' +
  'aria-checked:ring-2 aria-checked:ring-accent aria-checked:ring-offset-2 aria-checked:ring-offset-surface-1 forced-colors:aria-checked:outline'

const ALIGN_OPTIONS: readonly { value: TextAlign; label: ReactNode }[] = [
  { value: 'left', label: <AlignLabel icon={AlignLeft} text="À esquerda" /> },
  { value: 'center', label: <AlignLabel icon={AlignCenter} text="No centro" /> },
  { value: 'right', label: <AlignLabel icon={AlignRight} text="À direita" /> },
]

function AlignLabel({ icon, text }: { icon: typeof AlignLeft; text: string }) {
  return (
    <span className="inline-flex items-center justify-center">
      <Icon icon={icon} size="sm" />
      <span className="sr-only">{text}</span>
    </span>
  )
}

interface TextPanelProps {
  text: VideoText
  /** Instante do vídeo original no ponto da linha (para "Começar aqui" e "Terminar aqui"). */
  sourceTime: number
  onChange: (change: (text: VideoText) => VideoText) => void
  onTime: (edge: 'start' | 'end', sourceTime: number) => void
  onDuplicate: () => void
  /** Este texto acabou de ser copiado ou colado. */
  copied: boolean
  onCopy: () => void
  onPaste?: () => void
  onDelete: () => void
  onClose: () => void
  disabled: boolean
}

/**
 * O texto aberto, logo embaixo do player (o vídeo continua à vista enquanto a pessoa escreve): o campo do
 * texto e as abas Estilo, Cor e Ajustes (tamanho, alinhamento e quando aparece).
 */
export function TextPanel({ text, sourceTime, onChange, onTime, onDuplicate, copied, onCopy, onPaste, onDelete, onClose, disabled }: TextPanelProps) {
  const dock = useDock()
  const [tab, setTab] = useState<PanelTab>('style')
  const field = useRef<HTMLTextAreaElement>(null)
  const fieldId = useId()
  // Cada texto aberto monta este painel de novo (key): vazio ao abrir, é um texto novo, e o campo já vem pronto.
  const [startsEmpty] = useState(!text.text)
  useEffect(() => {
    if (startsEmpty) field.current?.focus({ preventScroll: true })
  }, [startsEmpty])
  // Na barra do celular, o campo só existe com Escrever aberto: quem o abre quer escrever.
  const writing = useCallback((element: HTMLTextAreaElement | null) => element?.focus({ preventScroll: true }), [])

  const set = (patch: Partial<VideoText>) => onChange((current) => ({ ...current, ...patch }))

  const input = (ref: Ref<HTMLTextAreaElement>) => (
    <textarea
      ref={ref}
      id={fieldId}
      value={text.text}
      maxLength={TEXT_LIMITS.maxLength}
      rows={2}
      placeholder="Digite o texto"
      disabled={disabled}
      onChange={(event) => set({ text: event.currentTarget.value })}
      className="min-h-11 min-w-0 flex-1 resize-none rounded-md border border-stroke bg-surface-2 px-3 py-2 text-base text-fg placeholder:text-fg-subtle focus-visible:border-accent"
    />
  )
  const styles = (
    <ChoiceGrid<TextStyleId>
      label="Estilo do texto"
      columns={4}
      value={text.style}
      onChange={(style) => set({ style })}
      optionClassName={TILE}
      options={TEXT_STYLES.map((style) => ({ value: style.id, name: style.name, content: () => <StylePreview style={style.id} color={text.color} font={text.font} /> }))}
    />
  )
  const fonts = (
    <ChoiceGrid<TextFontId>
      label="Fonte do texto"
      columns={4}
      value={text.font ?? 'inter'}
      onChange={(font) => set({ font })}
      optionClassName={TILE}
      options={TEXT_FONTS.map((font) => ({
        value: font.id,
        name: font.name,
        content: () => (
          <span className="grid justify-items-center gap-1 pb-1">
            <StylePreview style={text.style} color={text.color} font={font.id} />
            {/* O nome à vista: no celular não há a dica de passar o mouse. */}
            <span aria-hidden="true" className="max-w-full truncate rounded-sm bg-bg/70 px-1.5 text-[11px] leading-4 font-medium text-fg">
              {font.name}
            </span>
          </span>
        ),
      }))}
    />
  )
  const colors = (
    <ChoiceGrid
      label="Cor do texto"
      columns={5}
      value={TEXT_COLORS.some((color) => color.value === text.color) ? text.color : undefined}
      onChange={(color) => set({ color })}
      optionClassName={SWATCH}
      options={TEXT_COLORS.map((color) => ({
        value: color.value,
        name: color.name,
        content: () => <span className="size-8 rounded-full shadow-1 ring-1 ring-white/25 ring-inset" style={{ backgroundColor: color.value }} />,
      }))}
    />
  )
  const adjust = (
    <>
      <Slider label="Tamanho" value={toSlider(text.size)} onChange={(value) => set({ size: fromSlider(value) })} formatValue={(value) => `${value}%`} resetTo={toSlider(TEXT_LIMITS.defaultSize)} />
      <SegmentedControl<TextAlign> label="Alinhamento" options={ALIGN_OPTIONS} value={text.align} onChange={(align) => set({ align })} compact />
      <DockOption label="Quando aparece">
        <div className="grid gap-2">
          <p className="text-sm font-medium text-fg">Quando aparece</p>
          <p className="text-sm text-fg-muted tabular-nums">{`De ${formatTime(text.start)} a ${formatTime(text.end)} do vídeo original`}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={ArrowRightToLine} className="pointer-coarse:h-11" disabled={disabled} onClick={() => onTime('start', sourceTime)}>
              Começar aqui
            </Button>
            <Button size="sm" icon={ArrowLeftToLine} className="pointer-coarse:h-11" disabled={disabled} onClick={() => onTime('end', sourceTime)}>
              Terminar aqui
            </Button>
          </div>
          <p className="text-xs text-fg-muted">Posicione a linha da barra no ponto desejado e toque em um dos botões, ou arraste as pontas do bloco do texto na barra.</p>
        </div>
      </DockOption>
    </>
  )

  if (dock) {
    return (
      <DockSelection id={String(text.id)} name={text.text.trim() || 'texto novo'}>
        <DockOption label="Escrever" autoOpen={startsEmpty}>
          <label htmlFor={fieldId} className="sr-only">
            Texto
          </label>
          {input(writing)}
        </DockOption>
        {colors}
        <CopyPasteChip copied={copied} disabled={disabled} onCopy={onCopy} onPaste={() => onPaste?.()} />
        <DockChip label="Excluir" icon={Trash2} danger disabled={disabled} onClick={onDelete} />
        {styles}
        {fonts}
        {adjust}
        <DockChip label="Concluir o texto" icon={Check} onClick={onClose} />
      </DockSelection>
    )
  }

  return (
    <section aria-label="Texto aberto" className="grid animate-enter gap-3 rounded-xl border border-border-strong bg-surface-1 p-3 shadow-2 sm:p-4">
      <div className="flex items-start gap-2">
        <label htmlFor={fieldId} className="sr-only">
          Texto
        </label>
        {input(field)}
        <IconButton icon={Check} label="Concluir o texto" variant="primary" tooltipAlign="end" onClick={onClose} />
      </div>

      <Tabs<PanelTab>
        label="Aparência do texto"
        value={tab}
        onChange={setTab}
        className="gap-4"
        items={[
          {
            value: 'style',
            label: 'Estilo',
            content: styles,
          },
          {
            value: 'font',
            label: 'Fonte',
            content: fonts,
          },
          {
            value: 'color',
            label: 'Cor',
            content: colors,
          },
          {
            value: 'adjust',
            label: 'Ajustes',
            content: adjust,
          },
        ]}
      />

      <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-3">
        <Button variant="ghost" size="sm" icon={Copy} className="pointer-coarse:h-11" disabled={disabled} onClick={onDuplicate}>
          Duplicar
        </Button>
        <Button variant="danger" size="sm" icon={Trash2} className="pointer-coarse:h-11" disabled={disabled} onClick={onDelete}>
          Excluir texto
        </Button>
      </div>
    </section>
  )
}
