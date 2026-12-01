import { FORMAT_DEFAULTS, editTool, type FormatOptions } from './common'

/* Edições em lote, com prévia ao vivo. */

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
