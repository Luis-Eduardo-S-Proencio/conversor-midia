/**
 * Um grão bem leve na cópia que o modelo do Remover fundo lê, e só nela, quando o fundo é liso: de uma cor exata, como o
 * de uma arte ou de um produto já recortado, ou o papel de um estúdio. O modelo foi treinado com fotos, que sempre têm ruído; numa área
 * sem variação nenhuma, ele se perde. Medido em 30/12/2026: num fundo branco ou azul liso, um quarto do fundo voltava
 * em manchas, e o objeto ganhava furinhos; com o grão, menos de 0,1%.
 *
 * Só entra quando quase toda a borda da imagem tem a mesma cor, e só onde a vizinhança é lisa. Nenhuma das fotos da
 * medição passa por aí: nelas o grão não ajuda e, num degradê suave, pode mudar o que o modelo escolhe.
 */

/** Largura da borda conferida, em partes do lado. */
const BORDER_SHARE = 1 / 128

/**
 * Quanto da borda precisa ter a mesma cor, conforme a diferença aceita em cada canal: num fundo digital, o objeto pode
 * encostar num lado; com os tons do estúdio, quase ela toda. Nas imagens medidas que não têm fundo liso, no máximo 73% e
 * 82%.
 */
const FLAT_BORDERS = [
  { tolerance: 4, share: 0.8 },
  { tolerance: 10, share: 0.88 },
] as const

/** Área lisa: numa vizinhança de 5 × 5, cada canal varia até aqui. */
const REACH = 2
const FLAT_RANGE = 6

/** O maior desvio do grão, em cada canal (o mesmo nos três: muda a luz, não a cor). */
const GRAIN = 32

function median(values: Uint8Array): number {
  return values.toSorted()[values.length >> 1] ?? 0
}

/** Quase toda a borda tem a mesma cor? */
function hasFlatBorder(data: Uint8ClampedArray, side: number): boolean {
  const width = Math.max(1, Math.round(side * BORDER_SHARE))
  const points: number[] = []
  for (let y = 0; y < side; y += 1) {
    const whole = y < width || y >= side - width
    for (let x = 0; x < side; x += 1) {
      if (whole || x < width || x >= side - width) points.push((y * side + x) * 4)
    }
  }
  const color = [0, 1, 2].map((channel) => median(Uint8Array.from(points, (at) => data[at + channel] ?? 0)))
  return FLAT_BORDERS.some(({ tolerance, share }) => points.filter((at) => color.every((value, channel) => Math.abs((data[at + channel] ?? 0) - value) <= tolerance)).length / points.length >= share)
}

/** 1 onde a vizinhança do ponto é lisa nos três canais. */
function flatPoints(data: Uint8ClampedArray, side: number): Uint8Array {
  const area = side * side
  const flat = new Uint8Array(area).fill(1)
  const high = new Uint8Array(area)
  const low = new Uint8Array(area)
  const clamp = (value: number) => Math.min(side - 1, Math.max(0, value))
  for (let channel = 0; channel < 3; channel += 1) {
    // O maior e o menor da vizinhança, uma direção de cada vez.
    for (let y = 0; y < side; y += 1) {
      for (let x = 0; x < side; x += 1) {
        let [most, least] = [0, 255]
        for (let step = -REACH; step <= REACH; step += 1) {
          const value = data[(y * side + clamp(x + step)) * 4 + channel] ?? 0
          if (value > most) most = value
          if (value < least) least = value
        }
        high[y * side + x] = most
        low[y * side + x] = least
      }
    }
    for (let y = 0; y < side; y += 1) {
      for (let x = 0; x < side; x += 1) {
        let [most, least] = [0, 255]
        for (let step = -REACH; step <= REACH; step += 1) {
          const at = clamp(y + step) * side + x
          most = Math.max(most, high[at] ?? 0)
          least = Math.min(least, low[at] ?? 0)
        }
        if (most - least > FLAT_RANGE) flat[y * side + x] = 0
      }
    }
  }
  return flat
}

/** Põe o grão em `data` (RGBA, `side` × `side`), se o fundo for liso; devolve se pôs. Sempre o mesmo para a mesma imagem. */
export function addFlatGrain(data: Uint8ClampedArray, side: number): boolean {
  if (!hasFlatBorder(data, side)) return false
  const flat = flatPoints(data, side)
  let seed = 1
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647
  for (let index = 0; index < flat.length; index += 1) {
    if (!flat[index]) continue
    const grain = Math.round((random() + random() - 1) * GRAIN)
    for (let channel = 0; channel < 3; channel += 1) data[index * 4 + channel] = (data[index * 4 + channel] ?? 0) + grain
  }
  return true
}
