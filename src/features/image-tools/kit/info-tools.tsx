import { Copy, MapPin, Pipette } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { CompareSlider } from '../../../components/tool/CompareSlider'
import { Alert } from '../../../components/ui/Alert'
import { IconButton } from '../../../components/ui/Button'
import { Icon } from '../../../components/ui/Icon'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { useToast } from '../../../components/ui/toast-context'
import { formatDimensions } from '../../../core/format'
import type { PaletteColor } from '../../../core/image/filters'
import { runImageTool } from '../../../workers/image-tools-client'
import type { PhotoMetadata } from '../../../core/image/exif'
import type { RunResult, ToolDefinition, WorkspaceProps } from '../../kit/types'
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
      toast({ message: 'O navegador não deixou copiar.' })
    }
  }
  return (
    <li className="flex items-center gap-3 rounded-lg border border-border bg-surface-1 p-2 pr-1">
      <span aria-hidden="true" className="size-12 shrink-0 rounded-md border border-border-strong" style={{ backgroundColor: hex }} />
      <span className="grid min-w-0 flex-1 gap-0.5 text-sm tabular-nums">
        <span className="font-semibold text-fg uppercase">{hex}</span>
        <span className="truncate text-xs text-fg-muted">{`RGB ${rgbOf(hex)}${detail ? `, ${detail}` : ''}`}</span>
      </span>
      <IconButton icon={Copy} size="sm" label={`Copiar ${hex.toUpperCase()}`} tooltipAlign="end" onClick={() => void copy(hex.toUpperCase())} />
    </li>
  )
}

/** Conta-gotas: a cor do ponto tocado na imagem. */
function Picker({ url, alt }: { url: string; alt: string }) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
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
    const [r = 0, g = 0, b = 0] = context.getImageData(x, y, 1, 1).data
    setColor(`#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`)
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
        Toque num ponto da imagem para saber a cor.
      </p>
      {color && (
        <ul aria-label="Cor do ponto tocado" className="max-w-sm">
          <Swatch hex={color} />
        </ul>
      )}
    </div>
  )
}

function ColorsWorkspace({ files: [item], options }: WorkspaceProps<ColorsOptions, ImageInfo>) {
  const { url } = useImagePreview(item?.file, null)
  const [colors, setColors] = useState<PaletteColor[]>([])
  const file = item?.file
  useEffect(() => {
    if (!file) return
    const controller = new AbortController()
    runImageTool('palette', { file, count: options.count }, { signal: controller.signal }).then(setColors, (error: unknown) => {
      if (!controller.signal.aborted && import.meta.env.DEV) console.warn(error)
    })
    return () => controller.abort()
  }, [file, options.count])
  return (
    <div className="grid gap-5">
      {url && <Picker url={url} alt={item?.file.name ?? ''} />}
      <section aria-label="Paleta" className="grid gap-3">
        <div aria-hidden="true" className="flex h-12 overflow-hidden rounded-lg border border-border">
          {colors.map((color) => (
            <span key={color.hex} style={{ backgroundColor: color.hex, flexGrow: Math.max(0.03, color.share) }} />
          ))}
        </div>
        <ul aria-label="Cores principais" className="grid gap-2 sm:grid-cols-2">
          {colors.map((color) => (
            <Swatch key={color.hex} hex={color.hex} detail={`${Math.max(1, Math.round(color.share * 100))}% da imagem`} />
          ))}
        </ul>
      </section>
    </div>
  )
}

export const colors: ToolDefinition<ColorsOptions, ImageInfo> = {
  id: 'image-colors',
  lead: 'Veja a paleta da imagem em HEX e RGB e descubra a cor de qualquer ponto.',
  input: imageInput(1),
  inspect: inspectImage,
  Workspace: ColorsWorkspace,
  hideFileList: true,
  defaults: { count: 8 },
  fields: [{ type: 'slider', key: 'count', label: 'Cores na paleta', min: 3, max: 16 }],
  action: 'Exportar paleta',
  busyLabel: 'Lendo as cores',
  doneLabel: 'Paleta pronta',
  async run({ files, options, signal }): Promise<RunResult> {
    const [item] = files
    if (!item) throw new Error('Sem arquivo')
    const found = await runImageTool('palette', { file: item.file, count: options.count }, { signal })
    const base = imageBase(item.file)
    const css = `:root {\n${found.map((color, index) => `  --cor-${index + 1}: ${color.hex};`).join('\n')}\n}\n`
    const list = found.map((color) => `${color.hex.toUpperCase()}\trgb(${rgbOf(color.hex)})\t${Math.round(color.share * 100)}%`).join('\n')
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

function FaviconWorkspace({ files: [item], options }: WorkspaceProps<FaviconOptions, ImageInfo>) {
  const { url } = useImagePreview(item?.file, null, 512)
  if (!url) return <p className="text-sm text-fg-muted">Abrindo a imagem…</p>
  const frame = (size: number) => ({ width: size, height: size, padding: size * (options.padding / 100), borderRadius: size * (options.radius / 100), ...(!options.transparent && { backgroundColor: options.background }) })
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

export const favicon: ToolDefinition<FaviconOptions, ImageInfo> = {
  id: 'image-favicon',
  lead: 'Crie todos os ícones de um site ou app a partir de uma imagem: ICO, PNG e o arquivo do PWA.',
  input: imageInput(1),
  inspect: inspectImage,
  Workspace: FaviconWorkspace,
  hideFileList: true,
  defaults: { transparent: true, background: '#ffffff', padding: 0, radius: 0, name: 'Meu site' },
  fields: [
    { type: 'toggle', key: 'transparent', label: 'Fundo transparente' },
    { type: 'color', key: 'background', label: 'Cor do fundo', when: (o) => !o.transparent },
    { type: 'slider', key: 'padding', label: 'Margem', min: 0, max: 30, format: (v) => `${v}%` },
    { type: 'slider', key: 'radius', label: 'Cantos', min: 0, max: 50, format: (v) => (v === 0 ? 'Retos' : `${v}%`) },
    { type: 'text', key: 'name', label: 'Nome do site', maxLength: 60, hint: 'Vai no arquivo site.webmanifest.' },
  ],
  action: 'Criar ícones',
  busyLabel: 'Criando os ícones',
  doneLabel: 'Ícones prontos',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const [item] = files
    if (!item) throw new Error('Sem arquivo')
    const { files: icons } = await runImageTool('favicon', { file: item.file, background: options.transparent ? null : options.background, padding: options.padding / 100, radius: options.radius / 100 }, { signal, onProgress })
    const manifest = {
      name: options.name,
      short_name: options.name,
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

/* Metadados */

type MetadataInfo = PhotoMetadata & ImageInfo

const coordinate = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 5, maximumFractionDigits: 5 })

function MetadataWorkspace({ files }: WorkspaceProps<object, MetadataInfo>) {
  return (
    <div className="grid gap-4">
      {files.map(({ id, file, info }) => {
        if (!info) return null
        const empty = info.entries.length === 0 && !info.position && info.blocks.length === 0
        return (
          <section key={id} aria-label={file.name} className="grid gap-3 rounded-lg border border-border bg-surface-1 p-4">
            <h3 className="text-sm font-semibold break-all text-fg">{file.name}</h3>
            {info.position && (
              <Alert variant="warning" title="Esta foto diz onde foi tirada" live={false}>
                <span className="flex items-center gap-1.5 tabular-nums">
                  <Icon icon={MapPin} size="sm" />
                  {`Latitude ${coordinate(info.position.latitude)}, longitude ${coordinate(info.position.longitude)}`}
                </span>
              </Alert>
            )}
            {empty ? (
              <p className="text-sm text-fg-muted">Nenhum metadado encontrado nesta imagem.</p>
            ) : (
              <dl className="grid gap-2">
                {[...info.entries, ...info.blocks.map((block) => ({ label: 'Também há', value: block, sensitive: false }))].map((entry, index) => (
                  <div key={`${entry.label}-${index}`} className="grid gap-0.5 sm:grid-cols-[13rem_minmax(0,1fr)]">
                    <dt className="text-sm text-fg-subtle">{entry.label}</dt>
                    <dd className="text-sm break-words text-fg">{entry.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        )
      })}
    </div>
  )
}

export const metadata: ToolDefinition<object, MetadataInfo> = {
  id: 'image-metadata',
  lead: 'Veja o que a foto conta (lugar, data, câmera) e remova tudo, sem perder qualidade.',
  input: imageInput(20),
  async inspect(file, _kind, signal) {
    const info = await runImageTool('metadata', { file }, { signal })
    return { info, meta: [{ label: 'Medidas', value: formatDimensions(info.width, info.height) }] }
  },
  Workspace: MetadataWorkspace,
  defaults: {},
  caveat: 'Em JPG, PNG e WEBP os pixels não são tocados. HEIC, AVIF, GIF, BMP e TIFF são regravados em JPG ou PNG.',
  action: 'Remover metadados',
  busyLabel: 'Removendo',
  doneLabel: 'Metadados removidos',
  async run({ files, signal, onProgress }): Promise<RunResult> {
    const outputs: RunResult['files'] = []
    let reencoded = 0
    for (const [index, item] of files.entries()) {
      const result = await runImageTool('strip', { file: item.file }, { signal })
      if (result.reencoded) reencoded += 1
      outputs.push({ name: `${imageBase(item.file)}-limpa.${result.extension}`, blob: result.blob })
      onProgress((index + 1) / files.length)
    }
    return { files: outputs, zipName: 'imagens-sem-metadados.zip', notes: reencoded > 0 ? [`${reencoded === 1 ? '1 imagem foi regravada' : `${reencoded} imagens foram regravadas`}, porque o formato não permite só tirar os dados.`] : [] }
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
  const [result, setResult] = useState<{ url: string; share: number; sameSize: boolean } | null>(null)
  const fileA = first?.file
  const fileB = second?.file
  useEffect(() => {
    if (!fileA || !fileB) return
    const controller = new AbortController()
    let url: string | null = null
    runImageTool('compare', { a: fileA, b: fileB, threshold: options.threshold }, { signal: controller.signal }).then(
      ({ blob, share, sameSize }) => {
        if (controller.signal.aborted) return
        url = URL.createObjectURL(blob)
        setResult({ url, share, sameSize })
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
  if (!a.url || !b.url || !first || !second) return <p className="text-sm text-fg-muted">Abrindo as imagens…</p>
  const percent = result ? (result.share * 100).toLocaleString('pt-BR', { maximumFractionDigits: result.share < 0.01 ? 3 : 1 }) : null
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
          {result.share === 0 ? 'As imagens são iguais.' : `${percent}% dos pixels são diferentes.`}
          {!result.sameSize && ' As medidas são diferentes: a segunda foi ajustada à primeira para comparar.'}
        </p>
      )}
    </div>
  )
}

export const compare: ToolDefinition<CompareOptions, ImageInfo> = {
  id: 'image-compare',
  lead: 'Compare duas imagens com divisória, lado a lado ou com as diferenças em destaque.',
  input: imageInput(2, { min: 2 }),
  inspect: inspectImage,
  Workspace: CompareWorkspace,
  defaults: { threshold: 24 },
  fields: [{ type: 'slider', key: 'threshold', label: 'Ignorar diferenças pequenas', min: 0, max: 150, step: 2, format: (v) => (v === 0 ? 'Nada' : `Até ${v}`) }],
  action: 'Salvar diferenças',
  busyLabel: 'Comparando',
  doneLabel: 'Comparação pronta',
  async run({ files: [first, second], options, signal }): Promise<RunResult> {
    if (!first || !second) throw new Error('Faltam imagens')
    const { blob, share } = await runImageTool('compare', { a: first.file, b: second.file, threshold: options.threshold }, { signal })
    return { files: [{ name: `${imageBase(first.file)}-diferencas.png`, blob }], details: [{ label: 'Diferença', value: `${(share * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% dos pixels` }] }
  },
}

