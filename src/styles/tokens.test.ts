import { describe, expect, it } from 'vitest'
import { blend, contrastRatio, readColorTokens } from './contrast'
import tokensCss from './tokens.css?raw'

const tokens = readColorTokens(tokensCss)

function color(name: string): string {
  const value = tokens[name]
  if (!value) throw new Error(`Token de cor inexistente: ${name}`)
  return value
}

const TONES = ['image', 'video', 'document', 'audio', 'utility'] as const

/** As cores que um tom (`[data-tone="..."]`) põe no lugar do acento neutro. */
function toneTokens(tone: (typeof TONES)[number]): Record<string, string> {
  const block = new RegExp(`\\[data-tone="${tone}"\\]\\s*\\{([^}]*)\\}`).exec(tokensCss)?.[1]
  if (!block) throw new Error(`Tom inexistente: ${tone}`)
  return readColorTokens(block)
}

/** Fundo suave do acento: o acento a 10% sobre a superfície onde ele aparece. */
const softOver = (accent: string, over: string) => blend(accent, color(over), 0.1)

// Texto exige 4,5:1 (WCAG 1.4.3); bordas, indicadores e foco exigem 3:1 (WCAG 1.4.11).
const TEXT = 4.5
const NON_TEXT = 3

const SURFACES = ['bg', 'bg-subtle', 'surface-1', 'surface-2', 'surface-3'] as const

const pairs: Array<[foreground: string, background: string, minimum: number, use: string]> = [
  ...SURFACES.flatMap((surface): Array<[string, string, number, string]> => [
    ['fg', surface, TEXT, 'texto principal'],
    ['fg-muted', surface, TEXT, 'texto secundário'],
    ['fg-subtle', surface, TEXT, 'legenda'],
    ['accent', surface, TEXT, 'texto, ícone e link no acento neutro'],
    ['danger', surface, TEXT, 'erro'],
    ['success', surface, TEXT, 'sucesso'],
    ['warning', surface, TEXT, 'aviso'],
    ['stroke', surface, NON_TEXT, 'contorno de campo'],
  ]),
  ['fg', 'surface-hover', TEXT, 'texto principal em hover'],
  ['fg-muted', 'surface-hover', TEXT, 'texto secundário em hover'],
  ['fg-subtle', 'surface-hover', TEXT, 'legenda em hover'],
  ['on-accent', 'accent-solid', TEXT, 'texto do botão principal'],
  ['on-accent', 'accent-solid-hover', TEXT, 'texto do botão principal em hover'],
  ['on-accent', 'accent-solid-active', TEXT, 'texto do botão principal pressionado'],
  ['accent', 'surface-hover', NON_TEXT, 'anel de foco no fundo mais claro'],
  ['fg-muted', 'success-subtle', TEXT, 'corpo de mensagem de sucesso'],
  ['fg-muted', 'warning-subtle', TEXT, 'corpo de aviso'],
  ['fg-muted', 'danger-subtle', TEXT, 'corpo de mensagem de erro'],
  ['success', 'success-subtle', TEXT, 'título de mensagem de sucesso'],
  ['warning', 'warning-subtle', TEXT, 'título de aviso'],
  ['danger', 'danger-subtle', TEXT, 'título de erro e botão de perigo'],
  ['fg', 'surface-hover', NON_TEXT, 'ícone de ferramenta no ladrilho dentro de painel'],
]

describe('contraste dos tokens de cor', () => {
  it.each(pairs)('%s sobre %s atinge %d:1 (%s)', (foreground, background, minimum) => {
    expect(contrastRatio(color(foreground), color(background))).toBeGreaterThanOrEqual(minimum)
  })

  it.each(SURFACES)('texto no acento neutro sobre o fundo suave dele (seleção) em %s', (surface) => {
    expect(contrastRatio(color('accent'), softOver(color('accent'), surface))).toBeGreaterThanOrEqual(TEXT)
    expect(contrastRatio(color('fg'), softOver(color('accent'), surface))).toBeGreaterThanOrEqual(TEXT)
  })

  describe.each(TONES)('tom %s', (tone) => {
    const toned = toneTokens(tone)
    const accent = toned['accent'] ?? ''

    it('é a mesma cor da categoria declarada no tema', () => {
      expect(accent).toBe(color(`tone-${tone}`))
    })

    it.each(SURFACES)('texto e ícone no tom sobre %s, também sobre o fundo suave (seleção)', (surface) => {
      expect(contrastRatio(accent, color(surface))).toBeGreaterThanOrEqual(TEXT)
      expect(contrastRatio(accent, softOver(accent, surface))).toBeGreaterThanOrEqual(TEXT)
      expect(contrastRatio(color('fg'), softOver(accent, surface))).toBeGreaterThanOrEqual(TEXT)
    })

    it('texto escuro no botão principal, parado, em hover e pressionado', () => {
      for (const name of ['accent-solid', 'accent-solid-hover', 'accent-solid-active']) {
        const solid = toned[name]
        if (!solid) throw new Error(`${name} ausente no tom ${tone}`)
        expect(contrastRatio(color('on-accent'), solid), name).toBeGreaterThanOrEqual(TEXT)
      }
    })

    it('foco e parte preenchida do slider e do progresso sobre a trilha', () => {
      expect(contrastRatio(accent, color('surface-hover'))).toBeGreaterThanOrEqual(NON_TEXT)
    })
  })

  it('mantém as cores definidas na identidade v3', () => {
    expect(color('bg')).toBe('#0b0b0d')
    expect(color('bg-subtle')).toBe('#111114')
    expect(color('surface-1')).toBe('#18181c')
    expect(color('surface-2')).toBe('#202025')
    expect(color('fg')).toBe('#f5f5f7')
    expect(color('fg-muted')).toBe('#a1a1aa')
    expect(color('tone-image')).toBe('#a78bfa')
    expect(color('tone-video')).toBe('#38bdf8')
    expect(color('tone-document')).toBe('#f59e0b')
    expect(color('tone-audio')).toBe('#34d399')
    expect(color('tone-utility')).toBe('#94a3b8')
    expect(color('brand-start')).toBe('#8b5cf6')
    expect(color('brand-end')).toBe('#ec4899')
  })
})
