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

const SURFACES = ['bg', 'bg-subtle', 'surface-1', 'surface-2', 'surface-3', 'shelf'] as const

describe.each(Object.entries(THEMES))('contraste dos tokens de cor, tema %s', (_name, tokens) => {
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

    it('ícone no ladrilho do tom (14% dele sobre a surface-2)', () => {
      const tile = blend(color(`tone-${tone}`), color('surface-2'), 0.14)
      expect(contrastRatio(color(`tone-${tone}`), tile)).toBeGreaterThanOrEqual(NON_TEXT)
    })

    // No Início, o ícone é cheio na cor sóbria da categoria, com o desenho branco. O alto do degradê é um pouco
    // mais claro: onde o desenho começa, o branco entra a cerca de 6%.
    it('desenho branco sobre o ícone cheio do Início, também no alto do degradê', () => {
      const fill = color(`tone-${tone}-fill`)
      expect(contrastRatio(color('on-tone-fill'), fill)).toBeGreaterThanOrEqual(NON_TEXT)
      expect(contrastRatio(color('on-tone-fill'), blend(color('on-tone-fill'), fill, 0.06))).toBeGreaterThanOrEqual(NON_TEXT)
    })
  })
})

describe('identidade', () => {
  it('o roxo é a cor da marca nos dois temas, e cada categoria tem a sua cor só para identificar', () => {
    expect(dark['accent']).toBe('#a78bfa')
    expect(THEMES.claro['accent']).toBe('#6d28d9')
    expect(THEMES.claro['accent-solid']).toBe('#7c3aed')
    expect(/\[data-tone="image"\]\s*\{\s*--color-tone: var\(--color-tone-image\);\s*--color-tone-fill: var\(--color-tone-image-fill\);\s*\}/.test(tokensCss)).toBe(true)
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
    expect(dark['tone-utility']).toBe('#94a3b8')
    expect(dark['brand-start']).toBe('#8b5cf6')
    expect(dark['brand-end']).toBe('#ec4899')
  })

  it('o tema claro tem superfícies brancas sobre cinza-claro, não o escuro invertido', () => {
    expect(THEMES.claro['bg']).toBe('#f5f5f7')
    expect(THEMES.claro['surface-1']).toBe('#ffffff')
    expect(THEMES.claro['on-accent']).toBe('#ffffff')
  })
})
