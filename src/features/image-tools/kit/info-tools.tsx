import { Copy, Pipette } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { CompareSlider } from '../../../components/tool/CompareSlider'
import { BusyNote } from '../../../components/ui/BusyNote'
import { IconButton } from '../../../components/ui/Button'
import { Icon } from '../../../components/ui/Icon'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { useToast } from '../../../components/ui/toast-context'
import { wholePercents, type PaletteColor } from '../../../core/image/filters'
import { UserError } from '../../../core/user-error'
import { runImageTool } from '../../../workers/image-tools-client'
import type { ResultPreviewProps, RunResult, ToolDefinition, WorkspaceProps } from '../../kit/types'
import { imageBase, imageInput, inspectImage, type ImageInfo } from './common'
import { useImagePreview } from './useImagePreview'

/* Cores */

interface ColorsOptions {
  count: number
}

function rgbOf(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16)
  return `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`
}

function Swatch({ hex, detail }: { hex: string; detail?: string }) {
  const toast = useToast()
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast({ message: `${text} copiado.`, tone: 'success' })
    } catch {
      toast({ message: 'O navegador não permitiu copiar.' })
    }
  }
  return (
    <li className="flex items-center gap-3 rounded-lg border border-border bg-surface-1 p-2 pr-1">
      <span aria-hidden="true" className="size-12 shrink-0 rounded-md border border-border-strong" style={{ backgroundColor: hex }} />
      <span className="grid min-w-0 flex-1 gap-0.5 text-sm tabular-nums">
        <span className="font-semibold text-fg uppercase">{hex}</span>
        <span className="truncate text-xs text-fg-muted">{`RGB ${rgbOf(hex)}`}</span>
        {/* Numa linha própria: junto do RGB, no celular, a porcentagem era cortada. */}
        {detail && <span className="text-xs text-fg-subtle">{detail}</span>}
      </span>
      <IconButton icon={Copy} size="sm" label={`Copiar ${hex.toUpperCase()}`} tooltipAlign="end" onClick={() => void copy(hex.toUpperCase())} />
    </li>
  )
}

/** "73%", "Menos de 1%": juntas, as porcentagens da paleta somam 100. */
const shareLabels = (colors: readonly PaletteColor[]) => wholePercents(colors.map((color) => color.share)).map((percent) => (percent === 0 ? 'Menos de 1%' : `${percent}%`))

/** Sem nenhum ponto visível, não há paleta a mostrar nem a gravar. */
const NO_COLORS = 'Esta imagem é totalmente transparente: não há cores para extrair.'

/** Conta-gotas: a cor do ponto tocado na imagem. */
function Picker({ url, alt }: { url: string; alt: string }) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  /** `transparent`: o ponto não tem cor (o canvas responderia preto). */
  const [color, setColor] = useState<string | null>(null)
  function pick(event: MouseEvent<HTMLImageElement>) {
    const image = event.currentTarget
    const target = (canvas.current ??= document.createElement('canvas'))
    target.width = image.naturalWidth
    target.height = image.naturalHeight
    const context = target.getContext('2d', { willReadFrequently: true })
    if (!context) return
    context.drawImage(image, 0, 0)
    const rect = image.getBoundingClientRect()
    const x = Math.min(target.width - 1, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * target.width)))
    const y = Math.min(target.height - 1, Math.max(0, Math.floor(((event.clientY - rect.top) / rect.height) * target.height)))
    const [r = 0, g = 0, b = 0, alpha = 0] = context.getImageData(x, y, 1, 1).data
    setColor(alpha === 0 ? 'transparent' : `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`)
  }
  return (
    <div className="grid gap-3">
      <div className="grid place-items-center rounded-lg border border-border bg-bg p-3">
        {/* O teclado tem a paleta completa abaixo; o conta-gotas é um atalho para o ponteiro. */}
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
        <img src={url} alt={alt} onClick={pick} className="max-h-[45dvh] max-w-full cursor-crosshair bg-checker object-contain" />
      </div>
      <p className="flex items-center gap-2 text-xs text-fg-subtle">
        <Icon icon={Pipette} size="sm" />
        Toque em um ponto da imagem para identificar a cor.
      </p>
      {color === 'transparent' && <p className="text-sm text-fg-muted">Este ponto é transparente.</p>}
      {color && color !== 'transparent' && (
        <ul aria-label="Cor do ponto tocado" className="max-w-sm">
          <Swatch hex={color} />
        </ul>
      )}
    </div>
  )
}

function ColorsWorkspace({ files: [item], options }: WorkspaceProps<ColorsOptions, ImageInfo>) {
  const { url } = useImagePreview(item?.file, null)
  /** `null` enquanto a análise não termina. */
  const [colors, setColors] = useState<PaletteColor[] | null>(null)
  const file = item?.file
  useEffect(() => {
    if (!file) return
    const controller = new AbortController()
    runImageTool('palette', { file, count: options.count }, { signal: controller.signal }).then(setColors, (error: unknown) => {
      if (!controller.signal.aborted && import.meta.env.DEV) console.warn(error)
    })
    return () => controller.abort()
  }, [file, options.count])
  const found = colors ?? []
  const shares = shareLabels(found)
  return (
    <div className="grid gap-5">
      {url && <Picker url={url} alt={item?.file.name ?? ''} />}
      {colors?.length === 0 ? (
        <p role="status" className="text-sm text-fg-muted">
          {NO_COLORS}
        </p>
      ) : (
        <section aria-label="Paleta" className="grid gap-3">
          <div aria-hidden="true" className="flex h-12 overflow-hidden rounded-lg border border-border">
            {found.map((color) => (
              <span key={color.hex} style={{ backgroundColor: color.hex, flexGrow: Math.max(0.03, color.share) }} />
            ))}
          </div>
          <ul aria-label="Cores principais" className="grid gap-2 sm:grid-cols-2">
            {found.map((color, index) => (
              <Swatch key={color.hex} hex={color.hex} detail={`${shares[index]} da imagem`} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

export const colors: ToolDefinition<ColorsOptions, ImageInfo> = {
  id: 'image-colors',
  input: imageInput(1),
  inspect: inspectImage,
  Workspace: ColorsWorkspace,
  hideFileList: true,
  defaults: { count: 8 },
  fields: [{ type: 'slider', key: 'count', label: 'Cores na paleta', min: 3, max: 16 }],
  action: 'Exportar paleta',
  busyLabel: 'Analisando as cores',
  doneLabel: 'Paleta pronta',
  async run({ files, options, signal }): Promise<RunResult> {
    const [item] = files
    if (!item) throw new Error('Sem arquivo')
    const found = await runImageTool('palette', { file: item.file, count: options.count }, { signal })
    if (found.length === 0) throw new UserError(NO_COLORS)
    const base = imageBase(item.file)
    const css = `:root {\n${found.map((color, index) => `  --cor-${index + 1}: ${color.hex};`).join('\n')}\n}\n`
    const shares = shareLabels(found)
    const list = found.map((color, index) => `${color.hex.toUpperCase()}\trgb(${rgbOf(color.hex)})\t${shares[index]}`).join('\n')
    const canvas = document.createElement('canvas')
    canvas.width = found.length * 160
    canvas.height = 200
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Sem canvas')
    for (const [index, color] of found.entries()) {
      context.fillStyle = color.hex
      context.fillRect(index * 160, 0, 160, 150)
      context.fillStyle = '#ffffff'
      context.fillRect(index * 160, 150, 160, 50)
      context.fillStyle = '#111111'
      context.font = '600 20px sans-serif'
      context.textAlign = 'center'
      context.fillText(color.hex.toUpperCase(), index * 160 + 80, 182)
    }
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Sem imagem'))), 'image/png'))
    return {
      files: [
        { name: `${base}-paleta.png`, blob: png },
        { name: `${base}-paleta.css`, blob: new Blob([css], { type: 'text/css' }) },
        { name: `${base}-paleta.txt`, blob: new Blob([list], { type: 'text/plain' }) },
      ],
      zipName: `${base}-paleta.zip`,
    }
  },
}

/* Favicon */

interface FaviconOptions {
  transparent: boolean
  background: string
  padding: number
  radius: number
  name: string
}

const DEFAULT_SITE_NAME = 'Meu site'

function FaviconWorkspace({ files: [item], options }: WorkspaceProps<FaviconOptions, ImageInfo>) {
  const { url } = useImagePreview(item?.file, null, 512)
  if (!url) return <BusyNote>Abrindo a imagem…</BusyNote>
  const background = options.transparent ? null : options.background
  // O de 180 px é o do iPhone, que não aceita transparência e arredonda os cantos sozinho: no arquivo, fundo e cantos retos.
  const frame = (size: number) => {
    const forApple = size === 180
    const color = background ?? (forApple ? '#ffffff' : undefined)
    return { width: size, height: size, padding: size * (options.padding / 100), borderRadius: forApple ? 0 : size * (options.radius / 100), ...(color && { backgroundColor: color }) }
  }
  return (
    <div className="flex flex-wrap items-end gap-8 rounded-lg border border-border bg-surface-2 p-6">
      {[180, 64, 32, 16].map((size) => (
        <div key={size} className="grid justify-items-center gap-2">
          <img src={url} alt={size === 180 ? 'Prévia do ícone' : ''} className="object-contain" style={frame(size)} />
          <span className="text-xs text-fg-subtle tabular-nums">{`${size} px`}</span>
        </div>
      ))}
    </div>
  )
}

/** Os ícones prontos em tamanho real, lado a lado (o resultado padrão mostrava um ícone minúsculo num palco grande). */
const RESULT_ICONS: ReadonlyArray<readonly [string, number]> = [['apple-touch-icon.png', 180], ['favicon-32x32.png', 32], ['favicon-16x16.png', 16]]

function FaviconResult({ result }: ResultPreviewProps<FaviconOptions, ImageInfo>) {
  return (
    <div className="flex flex-wrap items-end justify-center gap-8 rounded-lg border border-border bg-surface-2 p-6">
      {RESULT_ICONS.map(([name, size]) => {
        const file = result.files.find((item) => item.name === name)
        return (
          file && (
            <div key={name} className="grid justify-items-center gap-2">
              <img src={file.url} alt={size === 180 ? 'Ícone pronto' : ''} width={size} height={size} />
              <span className="text-xs text-fg-subtle tabular-nums">{`${size} px`}</span>
            </div>
          )
        )
      })}
    </div>
  )
}

export const favicon: ToolDefinition<FaviconOptions, ImageInfo> = {
  id: 'image-favicon',
  input: imageInput(1),
  inspect: inspectImage,
  Workspace: FaviconWorkspace,
  ResultPreview: FaviconResult,
  hideFileList: true,
  defaults: { transparent: true, background: '#ffffff', padding: 0, radius: 0, name: DEFAULT_SITE_NAME },
  fields: [
    { type: 'toggle', key: 'transparent', label: 'Fundo transparente' },
    { type: 'color', key: 'background', label: 'Cor do fundo', when: (o) => !o.transparent },
    { type: 'slider', key: 'padding', label: 'Margem', min: 0, max: 30, format: (v) => `${v}%` },
    { type: 'slider', key: 'radius', label: 'Cantos', min: 0, max: 50, format: (v) => (v === 0 ? 'Retos' : `${v}%`) },
    { type: 'text', key: 'name', label: 'Nome do site', maxLength: 60, hint: 'Usado no arquivo site.webmanifest.' },
  ],
  action: 'Criar ícones',
  busyLabel: 'Criando os ícones',
  doneLabel: 'Ícones prontos',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const [item] = files
    if (!item) throw new Error('Sem arquivo')
    const { files: icons } = await runImageTool('favicon', { file: item.file, background: options.transparent ? null : options.background, padding: options.padding / 100, radius: options.radius / 100 }, { signal, onProgress })
    // Sem nome, o atalho do site na tela do celular ficaria sem título.
    const name = options.name.trim() || DEFAULT_SITE_NAME
    const manifest = {
      name,
      short_name: name,
      icons: [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })),
      theme_color: options.transparent ? '#ffffff' : options.background,
      background_color: options.transparent ? '#ffffff' : options.background,
      display: 'standalone',
    }
    const html = ['<link rel="icon" href="/favicon.ico" sizes="32x32">', '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">', '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">', '<link rel="apple-touch-icon" href="/apple-touch-icon.png">', '<link rel="manifest" href="/site.webmanifest">', ''].join('\n')
    return {
      files: [...icons, { name: 'site.webmanifest', blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/manifest+json' }) }, { name: 'codigo-html.txt', blob: new Blob([html], { type: 'text/plain' }) }],
      zipName: 'favicon.zip',
    }
  },
}

/* Comparar */

interface CompareOptions {
  threshold: number
}

function CompareWorkspace({ files: [first, second], options }: WorkspaceProps<CompareOptions, ImageInfo>) {
  const [view, setView] = useState<'slider' | 'side' | 'difference'>('slider')
  const a = useImagePreview(first?.file, null)
  const b = useImagePreview(second?.file, null)
  const [result, setResult] = useState<{ url: string; share: number; identical: boolean; sameSize: boolean } | null>(null)
  const fileA = first?.file
  const fileB = second?.file
  useEffect(() => {
    if (!fileA || !fileB) return
    const controller = new AbortController()
    let url: string | null = null
    runImageTool('compare', { a: fileA, b: fileB, threshold: options.threshold }, { signal: controller.signal }).then(
      ({ blob, share, identical, sameSize }) => {
        if (controller.signal.aborted) return
        url = URL.createObjectURL(blob)
        setResult({ url, share, identical, sameSize })
      },
      (error: unknown) => {
        if (!controller.signal.aborted && import.meta.env.DEV) console.warn(error)
      },
    )
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
      setResult(null)
    }
  }, [fileA, fileB, options.threshold])
  if (!a.url || !b.url || !first || !second) return <BusyNote>Abrindo as imagens…</BusyNote>
  const percent = result ? shareLabel(result.share) : null
  return (
    <div className="grid gap-4">
      <SegmentedControl
        label="Como comparar"
        hideLabel
        columns={3}
        options={[
          { value: 'slider', label: 'Divisória' },
          { value: 'side', label: 'Lado a lado' },
          { value: 'difference', label: 'Diferenças' },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'slider' && <CompareSlider beforeUrl={a.url} afterUrl={b.url} name={`${first.file.name} e ${second.file.name}`} />}
      {view === 'side' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            [a.url, first.file.name],
            [b.url, second.file.name],
          ].map(([url = '', name = '']) => (
            <figure key={name} className="grid gap-2 rounded-lg border border-border bg-bg p-3">
              <img src={url} alt={name} className="mx-auto max-h-[50dvh] max-w-full bg-checker object-contain" />
              <figcaption className="truncate text-center text-xs text-fg-muted">{name}</figcaption>
            </figure>
          ))}
        </div>
      )}
      {view === 'difference' && (result ? <img src={result.url} alt="Diferenças em destaque" className="mx-auto max-h-[55dvh] max-w-full rounded-lg border border-border object-contain" /> : <p className="text-sm text-fg-muted">Comparando…</p>)}
      {result && (
        <p role="status" className="text-sm text-fg-muted">
          {result.identical ? 'As imagens são iguais.' : result.share === 0 ? 'Há apenas diferenças pequenas, ignoradas pelo ajuste atual.' : `${percent} dos pixels são diferentes.`}
          {!result.sameSize && ' As medidas são diferentes: a segunda imagem foi ajustada à primeira para a comparação.'}
        </p>
      )}
    </div>
  )
}

/** "12,3%", "0,11%" ou, abaixo do que se lê, "Menos de 0,01%". */
function shareLabel(share: number): string {
  if (share > 0 && share < 0.0001) return 'Menos de 0,01%'
  return `${(share * 100).toLocaleString('pt-BR', { maximumFractionDigits: share < 0.01 ? 2 : 1 })}%`
}

export const compare: ToolDefinition<CompareOptions, ImageInfo> = {
  id: 'image-compare',
  input: imageInput(2, { min: 2 }),
  inspect: inspectImage,
  Workspace: CompareWorkspace,
  defaults: { threshold: 24 },
  fields: [{ type: 'slider', key: 'threshold', label: 'Ignorar diferenças pequenas', min: 0, max: 150, step: 2, format: (v) => (v === 0 ? 'Nenhuma' : `Até ${v}`) }],
  action: 'Salvar diferenças',
  busyLabel: 'Comparando',
  doneLabel: 'Comparação pronta',
  async run({ files: [first, second], options, signal }): Promise<RunResult> {
    if (!first || !second) throw new Error('Faltam imagens')
    const { blob, share, identical } = await runImageTool('compare', { a: first.file, b: second.file, threshold: options.threshold }, { signal })
    return { files: [{ name: `${imageBase(first.file)}-diferencas.png`, blob }], details: [{ label: 'Diferença', value: identical ? 'Nenhuma' : share === 0 ? 'Apenas pequenas, ignoradas' : `${shareLabel(share)} dos pixels` }] }
  },
}

