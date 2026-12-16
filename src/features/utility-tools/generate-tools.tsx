import { Copy, QrCode, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { encode } from 'uqr'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { Icon } from '../../components/ui/Icon'
import { useToast } from '../../components/ui/toast-context'
import { makeBarcode, type BarcodeKind } from '../../core/util/barcode'
import { entropyBits, makePassword, strengthLabel, type PasswordOptions } from '../../core/util/password'
import { UserError } from '../../core/user-error'
import type { RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'

/* Geradores: QR Code, código de barras e senhas. Tudo calculado no aparelho. */

const SVG_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n'

async function svgToPng(svg: string, width: number, height: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image(width, height)
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Sem canvas')
    context.imageSmoothingEnabled = false
    context.drawImage(image, 0, 0, width, height)
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Sem imagem'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/* QR Code */

type QrKind = 'link' | 'text' | 'wifi' | 'contact' | 'email' | 'phone' | 'whatsapp'

interface QrOptions {
  kind: QrKind
  text: string
  ssid: string
  password: string
  security: 'WPA' | 'WEP' | 'nopass'
  name: string
  phone: string
  email: string
  subject: string
  company: string
  level: 'L' | 'M' | 'Q' | 'H'
  foreground: string
  background: string
  size: string
}

const escapeWifi = (text: string) => text.replace(/([\\;,:"])/g, '\\$1')
const escapeCard = (text: string) => text.replace(/([\\;,])/g, '\\$1')
const digits = (text: string) => text.replace(/\D/g, '')

function qrText(o: QrOptions): string {
  switch (o.kind) {
    case 'link':
      return o.text.trim() === '' || /^[a-z][a-z0-9+.-]*:/i.test(o.text.trim()) ? o.text.trim() : `https://${o.text.trim()}`
    case 'wifi':
      return o.ssid.trim() === '' ? '' : `WIFI:T:${o.security};S:${escapeWifi(o.ssid)};${o.security === 'nopass' ? '' : `P:${escapeWifi(o.password)};`};`
    case 'contact':
      return o.name.trim() === '' ? '' : ['BEGIN:VCARD', 'VERSION:3.0', `N:${escapeCard(o.name)}`, `FN:${escapeCard(o.name)}`, ...(o.company ? [`ORG:${escapeCard(o.company)}`] : []), ...(o.phone ? [`TEL:${o.phone}`] : []), ...(o.email ? [`EMAIL:${o.email}`] : []), 'END:VCARD'].join('\n')
    case 'email':
      return o.email.trim() === '' ? '' : `mailto:${o.email.trim()}${o.subject ? `?subject=${encodeURIComponent(o.subject)}` : ''}`
    case 'phone':
      return digits(o.phone) === '' ? '' : `tel:${o.phone.trim().startsWith('+') ? '+' : ''}${digits(o.phone)}`
    case 'whatsapp':
      return digits(o.phone) === '' ? '' : `https://wa.me/${digits(o.phone)}${o.text ? `?text=${encodeURIComponent(o.text)}` : ''}`
    default:
      return o.text
  }
}

const QUIET = 4

function qrSvg(o: QrOptions): { svg: string; side: number } | null {
  const text = qrText(o)
  if (text === '') return null
  let data: boolean[][]
  try {
    data = encode(text, { ecc: o.level, border: 0 }).data
  } catch {
    return null // conteúdo maior que o QR Code comporta
  }
  const side = data.length + QUIET * 2
  const path = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + QUIET} ${y + QUIET}h1v1h-1z`] : []))).join('')
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges"><rect width="${side}" height="${side}" fill="${o.background}"/><path d="${path}" fill="${o.foreground}"/></svg>`, side }
}

/** O SVG é mostrado como imagem (nunca como HTML na página). */
function SvgImage({ svg, alt, className }: { svg: string; alt: string; className: string }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    if (image.current) image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [svg])
  return <img ref={image} alt={alt} className={className} />
}

function QrWorkspace({ options }: WorkspaceProps<QrOptions, unknown>) {
  const result = useMemo(() => qrSvg(options), [options])
  return (
    // Vazio, o quadro fica baixo no celular: alto, empurrava o campo do conteúdo para fora da tela.
    <div className={`grid place-items-center rounded-lg border border-border bg-bg p-6 ${result ? 'min-h-80' : 'min-h-28 md:min-h-80'}`}>
      {result ? (
        <SvgImage svg={result.svg} alt="Prévia do QR Code" className="w-full max-w-80 rounded-md" />
      ) : (
        // O lugar do código, com o desenho dele apagado: fica claro o que vai aparecer aqui.
        <div className="grid justify-items-center gap-3 text-center">
          <span aria-hidden="true" className="grid size-12 place-items-center rounded-lg bg-surface-3 text-fg-subtle max-md:hidden">
            <Icon icon={QrCode} size="lg" />
          </span>
          <p className="max-w-xs text-sm text-fg-muted">{qrText(options) === '' ? 'Preencha o conteúdo para ver o QR Code.' : 'O conteúdo é grande demais para um QR Code.'}</p>
        </div>
      )}
    </div>
  )
}

function contrastProblem(o: QrOptions): string | null {
  const luma = (hex: string) => [1, 3, 5].reduce((sum, from, index) => sum + (Number.parseInt(hex.slice(from, from + 2), 16) / 255) * ([0.2126, 0.7152, 0.0722][index] ?? 0), 0)
  return luma(o.background) - luma(o.foreground) < 0.35 ? 'Use cores com mais contraste (código escuro sobre fundo claro): com as cores atuais, os celulares podem não conseguir ler o código.' : null
}

export const qr: ToolDefinition<QrOptions, unknown> = {
  id: 'util-qr',
  disposableResult: true,
  lead: 'Crie QR Codes de link, Wi-Fi, contato, WhatsApp ou texto. O código não expira e não depende de nenhum site.',
  stageTitle: 'QR Code',
  Workspace: QrWorkspace,
  defaults: { kind: 'link', text: '', ssid: '', password: '', security: 'WPA', name: '', phone: '', email: '', subject: '', company: '', level: 'M', foreground: '#000000', background: '#ffffff', size: '1024' },
  fields: [
    {
      type: 'select',
      key: 'kind',
      label: 'Conteúdo',
      options: [
        { value: 'link', label: 'Link' },
        { value: 'text', label: 'Texto' },
        { value: 'wifi', label: 'Rede Wi-Fi' },
        { value: 'contact', label: 'Contato' },
        { value: 'whatsapp', label: 'WhatsApp' },
        { value: 'email', label: 'E-mail' },
        { value: 'phone', label: 'Telefone' },
      ],
    },
    { type: 'text', key: 'text', label: 'Endereço', placeholder: 'exemplo.com.br', maxLength: 1500, when: (o) => o.kind === 'link' },
    { type: 'text', key: 'text', label: 'Texto', multiline: true, maxLength: 1500, when: (o) => o.kind === 'text' },
    { type: 'text', key: 'ssid', label: 'Nome da rede', maxLength: 64, when: (o) => o.kind === 'wifi' },
    { type: 'text', key: 'password', label: 'Senha da rede', maxLength: 128, when: (o) => o.kind === 'wifi' && o.security !== 'nopass' },
    {
      type: 'segmented',
      key: 'security',
      label: 'Segurança',
      columns: 3,
      when: (o) => o.kind === 'wifi',
      options: [
        { value: 'WPA', label: 'WPA' },
        { value: 'WEP', label: 'WEP' },
        { value: 'nopass', label: 'Sem senha' },
      ],
    },
    { type: 'text', key: 'name', label: 'Nome', maxLength: 80, when: (o) => o.kind === 'contact' },
    { type: 'text', key: 'company', label: 'Empresa', maxLength: 80, when: (o) => o.kind === 'contact' },
    { type: 'text', key: 'phone', label: 'Telefone', placeholder: '+55 11 99999-9999', maxLength: 30, when: (o) => o.kind === 'contact' || o.kind === 'phone' || o.kind === 'whatsapp', hint: ({ kind }) => (kind === 'whatsapp' ? 'Informe com o código do país e o DDD.' : undefined) },
    { type: 'text', key: 'email', label: 'E-mail', maxLength: 120, when: (o) => o.kind === 'contact' || o.kind === 'email' },
    { type: 'text', key: 'subject', label: 'Assunto', maxLength: 120, when: (o) => o.kind === 'email' },
    { type: 'text', key: 'text', label: 'Mensagem', maxLength: 500, when: (o) => o.kind === 'whatsapp' },
    { type: 'color', key: 'foreground', label: 'Cor do código' },
    { type: 'color', key: 'background', label: 'Cor do fundo' },
    {
      type: 'select',
      key: 'level',
      label: 'Resistência a danos',
      options: [
        { value: 'L', label: 'Baixa (código mais simples)' },
        { value: 'M', label: 'Média' },
        { value: 'Q', label: 'Alta' },
        { value: 'H', label: 'Muito alta (para logotipo no centro)' },
      ],
    },
    {
      type: 'select',
      key: 'size',
      label: 'Tamanho do PNG',
      options: [
        { value: '512', label: '512 px' },
        { value: '1024', label: '1024 px' },
        { value: '2048', label: '2048 px (impressão)' },
      ],
    },
  ],
  validate: (o) => (qrText(o) === '' ? 'Preencha o conteúdo.' : qrSvg(o) ? contrastProblem(o) : 'O conteúdo é grande demais para um QR Code.'),
  action: 'Gerar QR Code',
  busyLabel: 'Gerando',
  doneLabel: 'QR Code pronto',
  async run({ options }): Promise<RunResult> {
    const result = qrSvg(options)
    if (!result) throw new UserError('O conteúdo é grande demais para um QR Code.')
    // Múltiplo exato de módulos: bordas nítidas, sem cinza.
    const side = Math.max(1, Math.round(Number(options.size) / result.side)) * result.side
    return {
      files: [
        { name: 'qr-code.png', blob: await svgToPng(result.svg, side, side) },
        { name: 'qr-code.svg', blob: new Blob([SVG_HEAD, result.svg], { type: 'image/svg+xml' }) },
      ],
      zipName: 'qr-code.zip',
    }
  },
}

/* Código de barras */

interface BarcodeOptions {
  kind: BarcodeKind
  text: string
  showText: boolean
  scale: number
  height: number
}

const BAR_QUIET = 12

function barcodeSvg(o: BarcodeOptions): { svg: string; width: number; height: number } | { message: string } {
  const result = makeBarcode(o.kind, o.text)
  if (!result.ok) return { message: result.message }
  const { modules, label, guards } = result.barcode
  const width = modules.length + BAR_QUIET * 2
  const guard = o.showText && guards.size > 0 ? 5 : 0
  const bars = Array.from(modules)
    .flatMap((bit, index) => (bit === '1' ? [`M${index + BAR_QUIET} 4h1v${o.height + (guards.has(index) ? guard : 0)}h-1z`] : []))
    .join('')
  const total = o.height + 8 + (o.showText ? 14 : 0)
  const safe = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const text = o.showText ? `<text x="${width / 2}" y="${o.height + 17}" font-family="monospace" font-size="12" text-anchor="middle" fill="#000000">${safe}</text>` : ''
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${total}" width="${width * o.scale}" height="${total * o.scale}"><rect width="${width}" height="${total}" fill="#ffffff"/><path d="${bars}" fill="#000000" shape-rendering="crispEdges"/>${text}</svg>`, width: width * o.scale, height: total * o.scale }
}

/** O erro do conteúdo fica no campo (vermelho, marcado); aqui, só o lugar do código, com a explicação no centro. */
function BarcodeWorkspace({ options }: WorkspaceProps<BarcodeOptions, unknown>) {
  const result = useMemo(() => barcodeSvg(options), [options])
  return (
    <div className={`grid place-items-center rounded-lg border border-border bg-bg p-6 text-center ${'svg' in result ? 'min-h-64' : 'min-h-28 md:min-h-64'}`}>
      {'svg' in result ? (
        <SvgImage svg={result.svg} alt="Prévia do código de barras" className="w-full max-w-lg" />
      ) : (
        <p className="max-w-xs text-sm text-fg-muted">{options.text.trim() === '' ? 'Digite o conteúdo para ver o código.' : 'O código será exibido aqui quando o conteúdo estiver correto.'}</p>
      )}
    </div>
  )
}

/** O que está errado no conteúdo escrito (nada enquanto está vazio). */
function barcodeError(options: BarcodeOptions): string | null {
  if (options.text.trim() === '') return null
  const result = makeBarcode(options.kind, options.text)
  return result.ok ? null : result.message
}

export const barcode: ToolDefinition<BarcodeOptions, unknown> = {
  id: 'util-barcode',
  disposableResult: true,
  lead: 'Gere códigos de barras para produtos e etiquetas, em PNG e SVG, com o dígito verificador conferido.',
  stageTitle: 'Código de barras',
  Workspace: BarcodeWorkspace,
  defaults: { kind: 'ean13', text: '', showText: true, scale: 4, height: 60 },
  fields: [
    {
      type: 'select',
      key: 'kind',
      label: 'Tipo',
      options: [
        { value: 'ean13', label: 'EAN-13 (produtos)' },
        { value: 'ean8', label: 'EAN-8 (produtos pequenos)' },
        { value: 'upca', label: 'UPC-A (EUA e Canadá)' },
        { value: 'code128', label: 'Code 128 (texto e números)' },
        { value: 'code39', label: 'Code 39' },
        { value: 'itf', label: 'ITF (caixas, ITF-14)' },
      ],
    },
    { type: 'text', key: 'text', label: 'Conteúdo', maxLength: 80, error: barcodeError, hint: ({ kind }) => (kind === 'ean13' ? '12 números (o 13º é calculado) ou os 13.' : kind === 'ean8' ? '7 números (o 8º é calculado) ou os 8.' : kind === 'upca' ? '11 números (o 12º é calculado) ou os 12.' : undefined) },
    { type: 'toggle', key: 'showText', label: 'Exibir o conteúdo abaixo das barras' },
    { type: 'slider', key: 'height', label: 'Altura das barras', min: 20, max: 120, step: 5 },
    { type: 'slider', key: 'scale', label: 'Tamanho', min: 1, max: 10, format: (v) => `${v}×` },
  ],
  caveat: 'Para comercializar um produto, o código EAN precisa ser registrado na GS1.',
  validate(options) {
    if (options.text.trim() === '') return 'Digite o conteúdo.'
    return barcodeError(options) === null ? null : 'Corrija o conteúdo para gerar o código.'
  },
  action: 'Gerar código',
  busyLabel: 'Gerando',
  doneLabel: 'Código pronto',
  async run({ options }): Promise<RunResult> {
    const result = barcodeSvg(options)
    if (!('svg' in result)) throw new UserError(result.message)
    return {
      files: [
        { name: 'codigo-de-barras.png', blob: await svgToPng(result.svg, result.width, result.height) },
        { name: 'codigo-de-barras.svg', blob: new Blob([SVG_HEAD, result.svg], { type: 'image/svg+xml' }) },
      ],
      zipName: 'codigo-de-barras.zip',
    }
  },
}

/* Senhas */

/** Quantas das quatro marcas acendem e a cor delas: Fraca, Razoável, Forte, Muito forte (os limites de strengthLabel). */
function strengthLevel(bits: number): { filled: number; color: string } {
  if (bits < 40) return { filled: 1, color: 'bg-danger' }
  if (bits < 60) return { filled: 2, color: 'bg-warning' }
  return { filled: bits < 80 ? 3 : 4, color: 'bg-success' }
}

/** A força em texto (o que conta) e, ao lado, quatro marcas que enchem com ela: só visual, o texto já diz tudo. */
function StrengthMeter({ bits }: { bits: number }) {
  const { filled, color } = strengthLevel(bits)
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="flex shrink-0 gap-1">
        {[0, 1, 2, 3].map((index) => (
          <span key={index} className={cx('h-1.5 w-6 rounded-full transition-colors duration-(--dur-2)', index < filled ? color : 'bg-surface-hover')} />
        ))}
      </span>
      <p className="text-sm text-fg-muted">{`Força: ${strengthLabel(bits)} (${bits} bits)`}</p>
    </div>
  )
}

interface PasswordToolOptions extends PasswordOptions {
  count: number
  /** Muda para gerar de novo. */
  turn: number
}

function PasswordWorkspace({ options, onChange }: WorkspaceProps<PasswordToolOptions, unknown>) {
  const toast = useToast()
  // A senha muda quando as opções mudam ou a pessoa pede outra.
  const key = JSON.stringify(options)
  const [current, setCurrent] = useState({ key, passwords: [] as string[] })
  if (current.key !== key || current.passwords.length === 0) setCurrent({ key, passwords: Array.from({ length: options.count }, () => makePassword(options)) })
  const bits = entropyBits(options)
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast({ message: 'Senha copiada.', tone: 'success' })
    } catch {
      toast({ message: 'O navegador não permitiu copiar. Selecione a senha e copie manualmente.' })
    }
  }
  return (
    <div className="grid gap-4">
      <ul aria-label="Senhas geradas" className="grid gap-2">
        {current.passwords.map((password, index) => (
          <li key={index} className="flex items-center gap-3 rounded-lg border border-border bg-bg py-2 pr-2 pl-4">
            <code className="min-w-0 flex-1 font-mono text-lg break-all text-fg">{password === '' ? 'Escolha pelo menos um tipo de caractere.' : password}</code>
            {password !== '' && (
              <Button size="sm" icon={Copy} onClick={() => void copy(password)}>
                Copiar
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StrengthMeter bits={bits} />
        <Button icon={RefreshCw} onClick={() => onChange({ turn: options.turn + 1 })}>
          Gerar novamente
        </Button>
      </div>
    </div>
  )
}

export const password: ToolDefinition<PasswordToolOptions, unknown> = {
  id: 'util-password',
  disposableResult: true,
  lead: 'Gere senhas fortes e aleatórias no seu aparelho. Nenhuma senha é armazenada ou enviada.',
  stageTitle: 'Senhas',
  Workspace: PasswordWorkspace,
  defaults: { length: 16, lower: true, upper: true, digits: true, symbols: true, clear: true, count: 1, turn: 0 },
  fields: [
    { type: 'slider', key: 'length', label: 'Tamanho', min: 6, max: 64, format: (v) => `${v} caracteres` },
    { type: 'toggle', key: 'lower', label: 'Letras minúsculas' },
    { type: 'toggle', key: 'upper', label: 'Letras maiúsculas' },
    { type: 'toggle', key: 'digits', label: 'Números' },
    { type: 'toggle', key: 'symbols', label: 'Símbolos' },
    { type: 'toggle', key: 'clear', label: 'Evitar letras parecidas', hint: 'Sem l, 1, I, O e 0.' },
    { type: 'slider', key: 'count', label: 'Quantidade', min: 1, max: 20 },
  ],
  validate: (o) => (o.lower || o.upper || o.digits || o.symbols ? null : 'Escolha pelo menos um tipo de caractere.'),
  action: 'Salvar em TXT',
  busyLabel: 'Gerando',
  doneLabel: 'Senhas geradas',
  async run({ options }): Promise<RunResult> {
    const text = Array.from({ length: options.count }, () => makePassword(options)).join('\n')
    return { files: [{ name: 'senhas.txt', blob: new Blob([text], { type: 'text/plain' }) }], text, notes: ['Guarde as senhas em um gerenciador de senhas e apague este arquivo depois.'] }
  },
}
