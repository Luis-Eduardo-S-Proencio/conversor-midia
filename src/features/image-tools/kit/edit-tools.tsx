import { FORMAT_DEFAULTS, editTool, type FormatOptions } from './common'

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
