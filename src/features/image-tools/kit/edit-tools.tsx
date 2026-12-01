import { TEXT_FONTS, type TextFontId } from '../../../core/video/text'
import { NEUTRAL_COLOR, type ColorSettings } from '../../../core/image/filters'
import { FORMAT_DEFAULTS, editTool, type FormatOptions } from './common'

/* Edições em lote, com prévia ao vivo. */

const signed = (value: number) => (value > 0 ? `+${value}` : String(value))

/* Ajustar cores */

interface AdjustOptions extends FormatOptions, ColorSettings {}

export const adjust = editTool<AdjustOptions>({
  id: 'image-adjust',
  lead: 'Corrija brilho, contraste, saturação e temperatura, ou deixe em preto e branco, em uma ou várias fotos.',
  defaults: { ...FORMAT_DEFAULTS, ...NEUTRAL_COLOR },
  fields: [
    { type: 'slider', key: 'brightness', label: 'Brilho', min: -100, max: 100, format: signed },
    { type: 'slider', key: 'contrast', label: 'Contraste', min: -100, max: 100, format: signed },
    { type: 'slider', key: 'saturation', label: 'Saturação', min: -100, max: 100, format: signed },
    { type: 'slider', key: 'temperature', label: 'Temperatura', min: -100, max: 100, format: (v) => (v === 0 ? 'Neutra' : v > 0 ? `${v} quente` : `${-v} fria`) },
    { type: 'slider', key: 'grayscale', label: 'Preto e branco', min: 0, max: 100, format: (v) => `${v}%` },
    { type: 'slider', key: 'sepia', label: 'Sépia', min: 0, max: 100, format: (v) => `${v}%` },
  ],
  toEdit: ({ brightness, contrast, saturation, temperature, grayscale, sepia }) => ({ kind: 'adjust', brightness, contrast, saturation, temperature, grayscale, sepia }),
  validate: (o) => ([o.brightness, o.contrast, o.saturation, o.temperature, o.grayscale, o.sepia].every((value) => value === 0) ? 'Mude pelo menos um ajuste.' : null),
  suffix: 'ajustada',
  action: 'Aplicar ajustes',
  busyLabel: 'Ajustando',
  doneLabel: 'Ajustes aplicados',
  hideSizes: true,
})

/* Nitidez */

interface SharpenOptions extends FormatOptions {
  amount: number
  radius: number
}

export const sharpen = editTool<SharpenOptions>({
  id: 'image-sharpen',
  lead: 'Realce os contornos de fotos um pouco desfocadas.',
  defaults: { ...FORMAT_DEFAULTS, amount: 100, radius: 2 },
  fields: [
    { type: 'slider', key: 'amount', label: 'Força', min: 10, max: 300, step: 10, format: (v) => `${v}%` },
    { type: 'slider', key: 'radius', label: 'Largura do contorno', min: 1, max: 12, format: (v) => `${v} px`, hint: 'Maior para fotos grandes ou mais desfocadas.' },
  ],
  caveat: 'Realça o que existe na foto. O que ficou fora de foco não volta.',
  toEdit: ({ amount, radius }) => ({ kind: 'sharpen', amount: amount / 100, radius }),
  suffix: 'nitida',
  action: 'Melhorar nitidez',
  busyLabel: 'Realçando contornos',
  doneLabel: 'Nitidez melhorada',
  hideSizes: true,
})

/* Ampliar */

interface UpscaleOptions extends FormatOptions {
  factor: '1.5' | '2' | '3' | '4'
  sharpen: number
}

export const upscale = editTool<UpscaleOptions>({
  id: 'image-upscale',
  lead: 'Aumente as medidas da imagem em até 4 vezes, com contornos definidos, para imprimir ou mostrar maior.',
  defaults: { ...FORMAT_DEFAULTS, factor: '2', sharpen: 40 },
  fields: [
    {
      type: 'segmented',
      key: 'factor',
      label: 'Aumento',
      columns: 4,
      options: [
        { value: '1.5', label: '1,5×' },
        { value: '2', label: '2×' },
        { value: '3', label: '3×' },
        { value: '4', label: '4×' },
      ],
    },
    { type: 'slider', key: 'sharpen', label: 'Realce dos contornos', min: 0, max: 100, format: (v) => `${v}%` },
  ],
  caveat: 'A ampliação é feita por cálculo, com realce, sem inteligência artificial: a imagem fica maior e mais definida, mas detalhes novos não são criados. A prévia mostra a original.',
  toEdit: ({ factor, sharpen: amount }) => ({ kind: 'upscale', factor: Number(factor), sharpen: amount / 100 }),
  suffix: 'ampliada',
  action: 'Ampliar',
  busyLabel: 'Ampliando',
  doneLabel: 'Imagem ampliada',
  hideSizes: true,
})

/* Bordas e cantos */

interface BorderOptions extends FormatOptions {
  shape: 'rect' | 'rounded' | 'circle'
  radius: number
  width: number
  color: string
}

export const borders = editTool<BorderOptions>({
  id: 'image-border',
  lead: 'Arredonde os cantos, recorte em círculo e ponha uma moldura colorida.',
  defaults: { ...FORMAT_DEFAULTS, shape: 'rounded', radius: 12, width: 0, color: '#ffffff' },
  fields: [
    {
      type: 'segmented',
      key: 'shape',
      label: 'Cantos',
      columns: 3,
      options: [
        { value: 'rect', label: 'Retos' },
        { value: 'rounded', label: 'Redondos' },
        { value: 'circle', label: 'Círculo' },
      ],
    },
    { type: 'slider', key: 'radius', label: 'Arredondamento', min: 1, max: 50, format: (v) => `${v}%`, when: (o) => o.shape === 'rounded' },
    { type: 'slider', key: 'width', label: 'Espessura da moldura', min: 0, max: 25, format: (v) => (v === 0 ? 'Sem moldura' : `${v}%`) },
    { type: 'color', key: 'color', label: 'Cor da moldura', when: (o) => o.width > 0 },
  ],
  toEdit: ({ shape, radius, width, color }) => ({ kind: 'border', width: width / 100, color, radius: shape === 'rounded' ? radius / 100 : 0, circle: shape === 'circle' }),
  validate: (o) => (o.shape === 'rect' && o.width === 0 ? 'Escolha os cantos ou uma moldura.' : null),
  caveat: 'Cantos redondos precisam de transparência: no formato original, JPG vira PNG. Em JPG, o canto fica branco.',
  suffix: 'bordas',
  action: 'Aplicar',
  busyLabel: 'Aplicando',
  doneLabel: 'Bordas aplicadas',
  hideSizes: true,
})

/* Marca d'água */

interface WatermarkOptions extends FormatOptions {
  mark: 'text' | 'image'
  text: string
  image: File | null
  font: TextFontId
  color: string
  opacity: number
  scale: number
  rotation: number
  layout: 'single' | 'tile'
  place: string
}

const FONT_CHOICES = TEXT_FONTS.map((font) => ({ value: font.id, label: font.name }))

export const PLACE_CHOICES = [
  { value: 'bottom-right', label: 'Embaixo, à direita' },
  { value: 'bottom-left', label: 'Embaixo, à esquerda' },
  { value: 'bottom-center', label: 'Embaixo, no centro' },
  { value: 'middle-center', label: 'No centro' },
  { value: 'top-right', label: 'Em cima, à direita' },
  { value: 'top-left', label: 'Em cima, à esquerda' },
  { value: 'top-center', label: 'Em cima, no centro' },
]

export const watermark = editTool<WatermarkOptions>({
  id: 'image-watermark',
  lead: 'Ponha seu nome ou logo em uma ou várias fotos, uma vez ou repetido.',
  defaults: { ...FORMAT_DEFAULTS, mark: 'text', text: '© Seu nome', image: null, font: 'inter', color: '#ffffff', opacity: 60, scale: 30, rotation: 0, layout: 'single', place: 'bottom-right' },
  fields: [
    {
      type: 'segmented',
      key: 'mark',
      label: 'Marca',
      options: [
        { value: 'text', label: 'Texto' },
        { value: 'image', label: 'Logo' },
      ],
    },
    { type: 'text', key: 'text', label: 'Texto', maxLength: 80, when: (o) => o.mark === 'text' },
    { type: 'select', key: 'font', label: 'Letra', options: FONT_CHOICES, when: (o) => o.mark === 'text' },
    { type: 'color', key: 'color', label: 'Cor', when: (o) => o.mark === 'text' },
    { type: 'file', key: 'image', label: 'Logo', kinds: ['png', 'jpeg', 'webp'], button: 'Escolher logo', hint: 'PNG com fundo transparente fica melhor.', when: (o) => o.mark === 'image' },
    { type: 'slider', key: 'scale', label: 'Tamanho', min: 5, max: 100, format: (v) => `${v}% da largura` },
    { type: 'slider', key: 'opacity', label: 'Opacidade', min: 5, max: 100, format: (v) => `${v}%` },
    { type: 'slider', key: 'rotation', label: 'Inclinação', min: -90, max: 90, step: 5, format: (v) => `${v}°` },
    {
      type: 'segmented',
      key: 'layout',
      label: 'Repetição',
      options: [
        { value: 'single', label: 'Uma vez' },
        { value: 'tile', label: 'Foto toda' },
      ],
    },
    { type: 'select', key: 'place', label: 'Lugar', options: PLACE_CHOICES, when: (o) => o.layout === 'single' },
  ],
  toEdit: (o) => ({ kind: 'watermark', text: o.mark === 'text' ? o.text : '', image: o.mark === 'image' ? o.image : null, font: o.font, color: o.color, opacity: o.opacity / 100, scale: o.scale / 100, rotation: o.rotation, layout: o.layout, place: o.place }),
  validate: (o) => (o.mark === 'text' ? (o.text.trim() === '' ? 'Escreva o texto da marca.' : null) : o.image ? null : 'Escolha o logo.'),
  suffix: 'marca',
  action: 'Aplicar marca d’água',
  busyLabel: 'Aplicando a marca',
  doneLabel: 'Marca d’água aplicada',
  hideSizes: true,
})

/* Remover fundo */

interface BackgroundOptions extends FormatOptions {
  auto: boolean
  color: string
  tolerance: number
  connected: boolean
  feather: number
  result: 'transparent' | 'color'
  fill: string
}

export const background = editTool<BackgroundOptions>({
  id: 'image-background',
  lead: 'Apague um fundo de cor lisa e fique com o objeto em PNG transparente, ou troque a cor do fundo.',
  defaults: { ...FORMAT_DEFAULTS, auto: true, color: '#ffffff', tolerance: 18, connected: true, feather: 1, result: 'transparent', fill: '#ffffff' },
  max: 10,
  fields: [
    { type: 'slider', key: 'tolerance', label: 'Tolerância', min: 1, max: 100, format: (v) => `${v}%`, hint: 'Aumente se sobrar fundo; diminua se comer o objeto.' },
    { type: 'toggle', key: 'connected', label: 'Só o fundo em volta', hint: 'Desligado, apaga a cor também dentro do objeto.' },
    { type: 'slider', key: 'feather', label: 'Suavizar contorno', min: 0, max: 6, format: (v) => (v === 0 ? 'Não' : `${v} px`) },
    { type: 'toggle', key: 'auto', label: 'Achar a cor do fundo sozinho' },
    { type: 'color', key: 'color', label: 'Cor do fundo', when: (o) => !o.auto },
    {
      type: 'segmented',
      key: 'result',
      label: 'No lugar do fundo',
      options: [
        { value: 'transparent', label: 'Transparente' },
        { value: 'color', label: 'Cor' },
      ],
    },
    { type: 'color', key: 'fill', label: 'Cor nova', when: (o) => o.result === 'color' },
  ],
  caveat: 'Funciona com fundo liso (produto, logo, documento, parede uniforme). Não usa inteligência artificial: fundo com paisagem, móveis ou pessoas não é separado.',
  toEdit: (o) => ({ kind: 'background', tolerance: o.tolerance, connected: o.connected, feather: o.feather, fill: o.result === 'color' ? o.fill : null, ...(!o.auto && { color: o.color }) }),
  note: (removed) => (removed !== null && removed < 0.03 ? 'Quase nada foi apagado: o fundo pode não ser liso. Aumente a tolerância ou escolha a cor.' : removed !== null && removed > 0.97 ? 'Quase tudo foi apagado: diminua a tolerância.' : null),
  validate: (o) => (o.result === 'transparent' && o.format === 'jpeg' ? 'JPG não tem transparência: escolha PNG, WEBP ou AVIF.' : null),
  suffix: 'sem-fundo',
  action: 'Remover fundo',
  busyLabel: 'Removendo o fundo',
  doneLabel: 'Fundo removido',
  hideSizes: true,
})

/* Otimizar para sites */

interface WebOptions extends FormatOptions {
  side: '1200' | '1600' | '1920' | '2560' | '0'
}

export const web = editTool<WebOptions>({
  id: 'image-web',
  lead: 'Deixe as imagens no tamanho e no formato certos para sites, lojas e blogs, sem metadados.',
  defaults: { format: 'webp', quality: 80, side: '1600' },
  fields: [
    {
      type: 'select',
      key: 'side',
      label: 'Maior lado',
      options: [
        { value: '1200', label: '1200 px (blog e loja)' },
        { value: '1600', label: '1600 px (página inteira)' },
        { value: '1920', label: '1920 px (tela cheia)' },
        { value: '2560', label: '2560 px (telas grandes)' },
        { value: '0', label: 'Manter o tamanho' },
      ],
      hint: 'Imagens menores não são ampliadas.',
    },
  ],
  toEdit: ({ side }) => ({ kind: 'limit', side: side === '0' ? Number.MAX_SAFE_INTEGER : Number(side) }),
  suffix: 'web',
  action: 'Otimizar',
  busyLabel: 'Otimizando',
  doneLabel: 'Imagens otimizadas',
})

/* Redes sociais */

interface SocialOptions extends FormatOptions {
  preset: string
  mode: 'cover' | 'contain' | 'blur'
  color: string
}

/** Medidas recomendadas pelas plataformas (conferidas em 30/11/2026). */
const PRESETS: Record<string, { label: string; width: number; height: number }> = {
  'ig-post': { label: 'Instagram: post (4:5)', width: 1080, height: 1350 },
  'ig-square': { label: 'Instagram: quadrado', width: 1080, height: 1080 },
  story: { label: 'Stories, Reels e TikTok (9:16)', width: 1080, height: 1920 },
  'ig-profile': { label: 'Foto de perfil', width: 800, height: 800 },
  'fb-cover': { label: 'Facebook: capa', width: 1640, height: 624 },
  'fb-post': { label: 'Facebook: link e post', width: 1200, height: 630 },
  'yt-thumb': { label: 'YouTube: miniatura', width: 1280, height: 720 },
  'yt-banner': { label: 'YouTube: capa do canal', width: 2560, height: 1440 },
  'x-post': { label: 'X: post', width: 1600, height: 900 },
  'x-cover': { label: 'X: capa', width: 1500, height: 500 },
  'in-post': { label: 'LinkedIn: post', width: 1200, height: 627 },
  'in-cover': { label: 'LinkedIn: capa', width: 1584, height: 396 },
  'wa-status': { label: 'WhatsApp: status', width: 1080, height: 1920 },
  pin: { label: 'Pinterest: pin', width: 1000, height: 1500 },
}

export const social = editTool<SocialOptions>({
  id: 'image-social',
  lead: 'Prepare a foto nas medidas de cada rede: post, story, capa e miniatura.',
  defaults: { ...FORMAT_DEFAULTS, format: 'jpeg', preset: 'ig-post', mode: 'cover', color: '#ffffff' },
  fields: [
    { type: 'select', key: 'preset', label: 'Onde vai publicar', options: Object.entries(PRESETS).map(([value, { label, width, height }]) => ({ value, label: `${label} · ${width} × ${height}`.replace(' · ', ', ') })) },
    {
      type: 'segmented',
      key: 'mode',
      label: 'Enquadramento',
      columns: 3,
      options: [
        { value: 'cover', label: 'Preencher' },
        { value: 'contain', label: 'Inteira' },
        { value: 'blur', label: 'Fundo borrado' },
      ],
      hint: ({ mode }) => (mode === 'cover' ? 'As bordas que sobram são cortadas.' : mode === 'contain' ? 'A foto inteira, com a cor do fundo em volta.' : 'A foto inteira, sobre ela mesma borrada.'),
    },
    { type: 'color', key: 'color', label: 'Cor do fundo', when: (o) => o.mode === 'contain' },
  ],
  toEdit: (o) => {
    const preset = PRESETS[o.preset] ?? { width: 1080, height: 1080 }
    return { kind: 'fit', width: preset.width, height: preset.height, mode: o.mode, color: o.color }
  },
  suffix: 'rede-social',
  action: 'Criar imagem',
  busyLabel: 'Montando a imagem',
  doneLabel: 'Imagem pronta',
  hideSizes: true,
})
