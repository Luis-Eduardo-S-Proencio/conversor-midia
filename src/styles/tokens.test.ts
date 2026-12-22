import { describe, expect, it } from 'vitest'
import { blend, contrastRatio, readColorTokens } from './contrast'
import tokensCss from './tokens.css?raw'

/** Tema escuro: a primeira definição de cada cor (a do `@theme`). */
const dark = readColorTokens(tokensCss)

/** Tema claro: o bloco dele por cima do escuro (o que ele não troca, como a marca, vale igual). */
function lightTokens(): Record<string, string> {
  const block = /:root\[data-theme="light"\]\s*\{([^}]*)\}/.exec(tokensCss)?.[1]
  if (!block) throw new Error('Tema claro ausente em tokens.css')
  return { ...dark, ...readColorTokens(block) }
}

const THEMES = { escuro: dark, claro: lightTokens() } as const

const TONES = ['image', 'video', 'document', 'audio', 'utility'] as const

// Texto exige 4,5:1 (WCAG 1.4.3); bordas, indicadores e foco exigem 3:1 (WCAG 1.4.11).
const TEXT = 4.5
const NON_TEXT = 3

/** As cores com transparência de uma variável do tema: a primeira definição (escuro) ou a do bloco claro. */
function glass(name: string, theme: string): Array<{ color: string; alpha: number }> {
  const values = [...tokensCss.matchAll(new RegExp(`--${name}:([^;]*);`, 'g'))].map((match) => match[1] ?? '')
  const value = values[theme === 'escuro' ? 0 : 1] ?? ''
  const layers = [...value.matchAll(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/g)].map(([, r, g, b, alpha]) => ({
    color: `#${[r, g, b].map((channel) => Number(channel).toString(16).padStart(2, '0')).join('')}`,
    alpha: Number(alpha),
  }))
  if (layers.length === 0) throw new Error(`Vidro inexistente: ${name}, tema ${theme}`)
  return layers
}

/** As pontas do degradê de cada aba aberta: duas por aba. */
function barInks(theme: string): string[] {
  const values = [...tokensCss.matchAll(/--bar-(?:all|image|video|document|audio|utility)-(?:start|end): (#[0-9a-f]{6});/g)].map((match) => match[1] ?? '')
  return theme === 'escuro' ? values.slice(0, 12) : values.slice(12)
}

const SURFACES = ['bg', 'bg-subtle', 'surface-1', 'surface-2', 'surface-3'] as const

describe.each(Object.entries(THEMES))('contraste dos tokens de cor, tema %s', (theme, tokens) => {
  function color(name: string): string {
    const value = tokens[name]
    if (!value) throw new Error(`Token de cor inexistente: ${name}`)
    return value
  }

  /** Fundo suave do acento: o acento a 10% sobre a superfície onde ele aparece. */
  const softOver = (accent: string, over: string) => blend(accent, color(over), 0.1)

  const pairs: Array<[foreground: string, background: string, minimum: number, use: string]> = [
    ...SURFACES.flatMap((surface): Array<[string, string, number, string]> => [
      ['fg', surface, TEXT, 'texto principal'],
      ['fg-muted', surface, TEXT, 'texto secundário'],
      ['fg-subtle', surface, TEXT, 'legenda'],
      ['accent', surface, TEXT, 'texto, ícone e link no roxo da marca'],
      ['danger', surface, TEXT, 'erro'],
      ['success', surface, TEXT, 'sucesso'],
      ['warning', surface, TEXT, 'aviso'],
      ['stroke', surface, NON_TEXT, 'contorno de campo'],
    ]),
    ['fg', 'surface-hover', TEXT, 'texto principal em hover'],
    ['fg-muted', 'surface-hover', TEXT, 'texto secundário em hover'],
    ['fg-subtle', 'surface-hover', TEXT, 'legenda em hover'],
    ['on-accent', 'accent-solid', TEXT, 'texto sobre o roxo cheio'],
    ['on-primary', 'primary', TEXT, 'texto do botão principal'],
    ['on-primary', 'primary-hover', TEXT, 'texto do botão principal em hover'],
    ['on-primary', 'primary-active', TEXT, 'texto do botão principal pressionado'],
    ['primary', 'bg', NON_TEXT, 'botão principal sobre o fundo'],
    ['accent', 'surface-hover', NON_TEXT, 'anel de foco e parte preenchida do slider sobre a trilha'],
    ['fg-muted', 'success-subtle', TEXT, 'corpo de mensagem de sucesso'],
    ['fg-muted', 'warning-subtle', TEXT, 'corpo de aviso'],
    ['fg-muted', 'danger-subtle', TEXT, 'corpo de mensagem de erro'],
    ['success', 'success-subtle', TEXT, 'título de mensagem de sucesso'],
    ['warning', 'warning-subtle', TEXT, 'título de aviso'],
    ['danger', 'danger-subtle', TEXT, 'título de erro e botão de perigo'],
    ['fg', 'surface-hover', NON_TEXT, 'ícone de ferramenta no ladrilho dentro de painel'],
  ]

  it.each(pairs)('%s sobre %s atinge %d:1 (%s)', (foreground, background, minimum) => {
    expect(contrastRatio(color(foreground), color(background))).toBeGreaterThanOrEqual(minimum)
  })

  it.each(SURFACES)('texto no roxo e texto principal sobre o fundo suave dele (seleção) em %s', (surface) => {
    expect(contrastRatio(color('accent'), softOver(color('accent'), surface))).toBeGreaterThanOrEqual(TEXT)
    expect(contrastRatio(color('fg'), softOver(color('accent'), surface))).toBeGreaterThanOrEqual(TEXT)
  })

  // O tom identifica a categoria: ícone no ladrilho, ponto da navegação e, em alguns cartões, texto curto.
  describe.each(TONES)('tom %s', (tone) => {
    it.each(SURFACES)('texto e ícone no tom sobre %s', (surface) => {
      expect(contrastRatio(color(`tone-${tone}`), color(surface))).toBeGreaterThanOrEqual(TEXT)
    })

    it('desenho na cor do tom sobre o ladrilho neutro, também sob o ponteiro', () => {
      for (const tile of ['surface-3', 'surface-hover']) {
        expect(contrastRatio(color(`tone-${tone}`), color(tile))).toBeGreaterThanOrEqual(NON_TEXT)
      }
    })

  })

  // O vidro da barra do celular muda com o que passa por trás: vale sobre qualquer superfície do tema.
  describe.each(SURFACES)('barra de vidro sobre %s', (surface) => {
    const bar = glass('bar-glass', theme).map((layer) => blend(layer.color, color(surface), layer.alpha))
    const lens = glass('bar-lens', theme).flatMap((layer) => bar.map((under) => blend(layer.color, under, layer.alpha)))

    it('ícone das abas fechadas', () => {
      for (const background of bar) expect(contrastRatio(color('bar-ink'), background)).toBeGreaterThanOrEqual(NON_TEXT)
    })

    it('ícone da aba aberta, nas duas pontas do degradê de cada uma', () => {
      const inks = barInks(theme)
      expect(inks).toHaveLength(12)
      for (const background of lens) for (const ink of inks) expect(contrastRatio(ink, background)).toBeGreaterThanOrEqual(NON_TEXT)
    })
  })
})

describe('identidade', () => {
  it('o roxo é a cor da marca nos dois temas, e cada categoria tem a sua cor só para identificar', () => {
    expect(dark['accent']).toBe('#a78bfa')
    expect(THEMES.claro['accent']).toBe('#6d28d9')
    expect(THEMES.claro['accent-solid']).toBe('#7c3aed')
    expect(/\[data-tone="image"\]\s*\{\s*--color-tone: var\(--color-tone-image\);\s*\}/.test(tokensCss)).toBe(true)
    expect(dark['primary']).toBe('#f5f5f7')
    expect(THEMES.claro['primary']).toBe('#17171c')
    // Nenhum tom troca o acento: foco e seleção são sempre roxos.
    expect(/\[data-tone[^\]]*\]\s*\{[^}]*--color-(accent|primary)/.test(tokensCss)).toBe(false)
  })

  it('mantém o grafite do tema escuro e as cores das categorias', () => {
    expect(dark['bg']).toBe('#0b0b0d')
    expect(dark['bg-subtle']).toBe('#111114')
    expect(dark['surface-1']).toBe('#18181c')
    expect(dark['surface-2']).toBe('#202025')
    expect(dark['fg']).toBe('#f5f5f7')
    expect(dark['fg-muted']).toBe('#a1a1aa')
    expect(dark['tone-image']).toBe('#a78bfa')
    expect(dark['tone-video']).toBe('#38bdf8')
    expect(dark['tone-document']).toBe('#f59e0b')
    expect(dark['tone-audio']).toBe('#34d399')
    expect(dark['tone-utility']).toBe('#f5f5f7')
    expect(dark['brand-start']).toBe('#8b5cf6')
    expect(dark['brand-end']).toBe('#ec4899')
  })

  it('o tema claro tem superfícies brancas sobre cinza-claro, não o escuro invertido', () => {
    expect(THEMES.claro['bg']).toBe('#f5f5f7')
    expect(THEMES.claro['surface-1']).toBe('#ffffff')
    expect(THEMES.claro['on-accent']).toBe('#ffffff')
  })
})
