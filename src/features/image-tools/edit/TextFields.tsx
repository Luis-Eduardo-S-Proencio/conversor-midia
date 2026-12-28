import { AlignCenter, AlignLeft, AlignRight, Bold, CaseUpper, Italic, Strikethrough, Underline, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { ChoiceGrid } from '../../../components/ui/ChoiceGrid'
import { ColorField } from '../../../components/ui/ColorField'
import { DockOption, DockSwitch, NotInDock } from '../../../components/ui/dock'
import { useDock } from '../../../components/ui/dock-context'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Slider } from '../../../components/ui/Slider'
import { TextArea } from '../../../components/ui/TextArea'
import { Toggle } from '../../../components/ui/Toggle'
import { lengthForContent, shareOfContent, type FramePlan, type TextElement } from '../../../core/image/photo-edit'
import { TEXT_SHARE } from '../../../core/image/photo-elements'
import { TEXT_LOOK, TEXT_RANGE, textWeight } from '../../../core/image/text-shape'
import { PHOTO_TEXT_STYLES, styleOfText, withStyle, type TextStyle } from '../../../core/image/text-styles'
import { TEXT_FONTS, fontOf, type TextFontId } from '../../../core/video/text'
import { paintText } from '../../../workers/photo/paint-text'
import { hasBold } from '../../../workers/text-font-files'
import { useFontsReady } from '../../shared/text-fonts'

const percent = (value: number) => `${value}%`
const degrees = (value: number) => `${value}°`

const ALIGN = (
  [
    ['left', 'Esquerda', AlignLeft],
    ['center', 'Centro', AlignCenter],
    ['right', 'Direita', AlignRight],
  ] as const
).map(([value, name, icon]) => ({
  value,
  label: (
    <span className="inline-flex items-center justify-center">
      <Icon icon={icon} size="sm" />
      <span className="sr-only">{name}</span>
    </span>
  ),
}))

type Format = 'bold' | 'italic' | 'underline' | 'strike' | 'upper'

const FORMATS: ReadonlyArray<{ key: Format; label: string; icon: LucideIcon }> = [
  { key: 'bold', label: 'Negrito', icon: Bold },
  { key: 'italic', label: 'Itálico', icon: Italic },
  { key: 'underline', label: 'Sublinhado', icon: Underline },
  { key: 'strike', label: 'Tachado', icon: Strikethrough },
  { key: 'upper', label: 'Maiúsculas', icon: CaseUpper },
]

interface TextFieldsProps {
  item: TextElement
  plan: FramePlan
  onChange: (next: TextElement, group?: string) => void
  /** O texto que acabou de entrar: o campo já vem pronto para escrever. */
  focusKey: string | null
}

/** Um toque para cada: na barra do celular, botões dela; no painel, uma linha de botões. */
function FormatSwitches({ item, onChange }: Pick<TextFieldsProps, 'item' | 'onChange'>) {
  const dock = useDock()
  if (dock) return FORMATS.map(({ key, label }) => <DockSwitch key={key} label={label} checked={item[key] === true} disabled={false} onChange={(on) => onChange({ ...item, [key]: on })} />)
  return (
    <div role="group" aria-label="Formato" className="grid grid-cols-5 gap-1">
      {FORMATS.map(({ key, label, icon }) => (
        <button
          key={key}
          type="button"
          role="switch"
          aria-checked={item[key] === true}
          aria-label={label}
          title={label}
          onClick={() => onChange({ ...item, [key]: item[key] !== true })}
          className="pressable grid h-10 place-items-center rounded-md border border-border text-fg-muted hover:bg-surface-hover hover:text-fg aria-checked:border-accent aria-checked:bg-accent-soft aria-checked:text-accent pointer-coarse:h-11"
        >
          <Icon icon={icon} />
        </button>
      ))}
    </div>
  )
}

const TILE = 'pressable overflow-hidden rounded-md border border-border aria-checked:border-accent aria-checked:ring-1 aria-checked:ring-accent'

/** Medidas da amostra de um estilo: as da tela, dobradas para ficar nítida. */
const SAMPLE = { width: 152, height: 120, letter: 46 }

function StyleSample({ style, fonts }: { style: TextStyle; fonts: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const context = ref.current?.getContext('2d')
    if (!context) return
    const { width, height, letter } = SAMPLE
    context.clearRect(0, 0, width, height)
    context.save()
    context.translate(width / 2, height / 2)
    const arched = style.look.curve !== undefined
    const base: TextElement = { id: '', kind: 'text', text: arched ? 'Moldak' : 'Aa', x: 0, y: 0, size: 0, color: '#ffffff', font: 'inter', bold: true, align: 'center', outline: null, background: null, rotation: 0, opacity: 1 }
    paintText(context, withStyle(base, style), arched ? letter * 0.7 : letter)
    context.restore()
  }, [style, fonts])
  return <canvas ref={ref} aria-hidden="true" width={SAMPLE.width} height={SAMPLE.height} className="block h-15 w-full object-contain" />
}

const STYLE_FACES = PHOTO_TEXT_STYLES.map(({ look }) => ({ font: look.font ?? ('inter' as const), bold: look.bold ?? true, italic: look.italic ?? false }))

function StyleTiles({ item, onChange }: Pick<TextFieldsProps, 'item' | 'onChange'>) {
  const fonts = useFontsReady(STYLE_FACES)
  return (
    <ChoiceGrid
      label="Estilos"
      columns={4}
      value={styleOfText(item)?.id}
      onChange={(id) => {
        const style = PHOTO_TEXT_STYLES.find((candidate) => candidate.id === id)
        if (style) onChange(withStyle(item, style))
      }}
      optionClassName={`${TILE} bg-text-sample`}
      options={PHOTO_TEXT_STYLES.map((style) => ({ value: style.id, name: style.name, content: () => <StyleSample style={style} fonts={fonts} /> }))}
    />
  )
}

/** O negrito depois de trocar de letra: a que só tem um peso entra nele (engrossada pelo navegador, ela borra). */
const boldIn = (font: TextFontId, item: TextElement) => hasBold(font) && (item.bold || !hasBold(item.font))

function FontTiles({ item, onChange }: Pick<TextFieldsProps, 'item' | 'onChange'>) {
  // Cada letra aparece nela mesma: os arquivos são do próprio site e só vêm quando esta lista abre.
  useFontsReady(TEXT_FONTS.map(({ id }) => ({ font: id, bold: boldIn(id, item) })))
  return (
    <ChoiceGrid<TextFontId>
      label="Letra"
      columns={4}
      value={item.font}
      onChange={(font) => onChange({ ...item, font, bold: boldIn(font, item) })}
      optionClassName={`${TILE} bg-surface-2 text-fg`}
      options={TEXT_FONTS.map(({ id, name }) => ({
        value: id,
        name,
        content: () => (
          <span aria-hidden="true" className="grid h-15 content-center justify-items-center gap-0.5 px-0.5">
            <span className="h-7 text-xl leading-7 whitespace-nowrap" style={{ fontFamily: fontOf(id).family, fontWeight: textWeight({ font: id, bold: boldIn(id, item) }), fontSize: id === 'videogame' ? '0.875rem' : undefined }}>
              Abc
            </span>
            <span className="text-[11px] leading-4 font-medium whitespace-nowrap text-fg-muted">{name}</span>
          </span>
        ),
      }))}
    />
  )
}

interface EffectColorProps {
  label: string
  colorLabel: string
  value: string | null | undefined
  /** A cor com que o efeito começa, no painel. */
  start: string
  /** `null`: sem o efeito. */
  onChange: (color: string | null, group?: string) => void
  children?: ReactNode
}

/** Um efeito que é uma cor: no celular, "Nenhuma" o desliga; no painel, ele liga e desliga e só então mostra a cor. */
function EffectColor({ label, colorLabel, value = null, start, onChange, children }: EffectColorProps) {
  const dock = useDock()
  const group = colorLabel.toLowerCase()
  if (dock) {
    return (
      <ColorField label={label} value={value} onChange={(color) => onChange(color, group)} onClear={() => onChange(null)}>
        {children}
      </ColorField>
    )
  }
  return (
    <>
      <Toggle label={label} checked={value !== null} onChange={(on) => onChange(on ? start : null)} />
      {value !== null && (
        <div className="grid gap-4 border-l border-border pl-3">
          <ColorField label={colorLabel} value={value} onChange={(color) => onChange(color, group)} />
          {children}
        </div>
      )}
    </>
  )
}

interface ShareSliderProps {
  label: string
  value: number
  range: readonly [number, number]
  resetTo?: number
  onChange: (value: number) => void
}

/** Régua em % de uma medida guardada em vezes o tamanho da letra. */
function ShareSlider({ label, value, range, resetTo, onChange }: ShareSliderProps) {
  return <Slider label={label} min={Math.round(range[0] * 100)} max={Math.round(range[1] * 100)} value={Math.round(value * 100)} resetTo={resetTo === undefined ? undefined : Math.round(resetTo * 100)} formatValue={percent} onChange={(next) => onChange(next / 100)} />
}

/** Os ajustes de um texto, na ordem da linha do celular (escolhida pelo usuário em 28/12/2026). */
export function TextFields({ item, plan, onChange, focusKey }: TextFieldsProps) {
  const area = useRef<HTMLTextAreaElement>(null)
  // Texto novo: já pronto para escrever. No celular, a escrita é na própria foto.
  useEffect(() => {
    if (focusKey !== item.id || !matchMedia('(pointer: fine)').matches) return
    area.current?.focus()
    area.current?.select()
  }, [focusKey, item.id])
  const set = (changes: Partial<TextElement>, group?: string) => onChange({ ...item, ...changes }, group)
  const { shadow } = item

  return (
    <>
      <NotInDock>
        <Field label="Texto">{(control) => <TextArea {...control} ref={area} rows={2} value={item.text} maxLength={300} onChange={(event) => set({ text: event.currentTarget.value }, 'texto')} />}</Field>
      </NotInDock>
      <StyleTiles item={item} onChange={onChange} />
      <FormatSwitches item={item} onChange={onChange} />
      <FontTiles item={item} onChange={onChange} />
      <ColorField label="Cor" value={item.color} onChange={(color) => set({ color }, 'cor')} />
      <Slider label="Tamanho" min={TEXT_SHARE.min * 100} max={TEXT_SHARE.max * 100} value={Math.round(shareOfContent(plan, item.size) * 100)} formatValue={percent} onChange={(value) => set({ size: lengthForContent(plan, value / 100) }, 'tamanho')} />
      <SegmentedControl label="Alinhamento" options={ALIGN} value={item.align} columns={3} onChange={(align) => set({ align })} />
      <DockOption label="Espaçamento">
        <div className="grid gap-4">
          <ShareSlider label="Espaço entre letras" value={item.spacing ?? TEXT_LOOK.spacing} range={TEXT_RANGE.spacing} resetTo={TEXT_LOOK.spacing} onChange={(spacing) => set({ spacing }, 'letras')} />
          <ShareSlider label="Espaço entre linhas" value={item.leading ?? TEXT_LOOK.leading} range={TEXT_RANGE.leading} resetTo={TEXT_LOOK.leading} onChange={(leading) => set({ leading }, 'linhas')} />
        </div>
      </DockOption>
      <ShareSlider label="Curvar" value={item.curve ?? TEXT_LOOK.curve} range={[-1, 1]} resetTo={0} onChange={(curve) => set({ curve }, 'curva')} />
      <EffectColor label="Degradê" colorLabel="Segunda cor" value={item.gradient} start="#ff2d95" onChange={(gradient, group) => set({ gradient }, group)} />
      <EffectColor label="Contorno" colorLabel="Cor do contorno" value={item.outline} start="#000000" onChange={(outline, group) => set({ outline, ...(outline === null && { hollow: false }) }, group)}>
        <ShareSlider label="Espessura do contorno" value={item.outlineWidth ?? TEXT_LOOK.outlineWidth} range={TEXT_RANGE.outlineWidth} resetTo={TEXT_LOOK.outlineWidth} onChange={(outlineWidth) => set({ outlineWidth }, 'espessura-contorno')} />
        <Toggle label="Vazado" checked={item.hollow === true} onChange={(hollow) => set({ hollow })} />
      </EffectColor>
      <EffectColor label="Sombra" colorLabel="Cor da sombra" value={shadow?.color} start="#000000" onChange={(color, group) => set({ shadow: color === null ? null : { blur: 0.15, distance: 0.06, ...shadow, color } }, group)}>
        {shadow && (
          <>
            <ShareSlider label="Suavidade" value={shadow.blur} range={TEXT_RANGE.blur} onChange={(blur) => set({ shadow: { ...shadow, blur } }, 'suavidade')} />
            <ShareSlider label="Distância" value={shadow.distance} range={TEXT_RANGE.distance} onChange={(distance) => set({ shadow: { ...shadow, distance } }, 'distancia')} />
          </>
        )}
      </EffectColor>
      <EffectColor label="Fundo" colorLabel="Cor do fundo" value={item.background} start="#000000" onChange={(background, group) => set({ background }, group)}>
        <ShareSlider label="Cantos do fundo" value={item.backgroundRadius ?? TEXT_LOOK.backgroundRadius} range={TEXT_RANGE.backgroundRadius} onChange={(backgroundRadius) => set({ backgroundRadius }, 'cantos')} />
        <ShareSlider label="Opacidade do fundo" value={item.backgroundOpacity ?? TEXT_LOOK.backgroundOpacity} range={[0.1, 1]} onChange={(backgroundOpacity) => set({ backgroundOpacity }, 'opacidade-fundo')} />
      </EffectColor>
      <Slider label="Inclinação" min={-180} max={180} resetTo={0} value={item.rotation} formatValue={degrees} onChange={(rotation) => set({ rotation }, 'inclinacao')} />
    </>
  )
}
