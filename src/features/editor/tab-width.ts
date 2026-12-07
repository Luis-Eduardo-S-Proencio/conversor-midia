/** Largura mínima de um grupo na faixa do celular (px). */
const MIN_TAB = 72

/**
 * Quando os grupos não cabem na faixa do celular, a largura que deixa o último visível pela metade: com 6 grupos em
 * 360 px, o quinto aparecia quase inteiro e o sexto sumia, sem sinal de que a faixa rola. Cabendo, `undefined`: cada
 * um ocupa a sua parte.
 */
export function tabWidth(stripWidth: number, count: number): number | undefined {
  if (stripWidth <= 0 || count * MIN_TAB <= stripWidth) return undefined
  return stripWidth / (Math.floor(stripWidth / MIN_TAB - 0.5) + 0.5)
}
