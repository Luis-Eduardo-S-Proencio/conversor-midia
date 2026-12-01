/** Desfaz o preditor das imagens do PDF (PNG, 10 a 15, ou TIFF, 2), com 8 bits por componente. */

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

export function undoPredictor(data: Uint8Array, predictor: number, colors: number, columns: number): Uint8Array {
  const row = columns * colors
  if (predictor === 2) {
    const out = new Uint8Array(data)
    for (let start = 0; start + row <= out.length; start += row) for (let x = colors; x < row; x += 1) out[start + x] = ((out[start + x] ?? 0) + (out[start + x - colors] ?? 0)) & 255
    return out
  }
  const rows = Math.floor(data.length / (row + 1))
  const out = new Uint8Array(rows * row)
  for (let y = 0; y < rows; y += 1) {
    const from = y * (row + 1)
    const to = y * row
    const filter = data[from] ?? 0
    for (let x = 0; x < row; x += 1) {
      const value = data[from + 1 + x] ?? 0
      const left = x >= colors ? (out[to + x - colors] ?? 0) : 0
      const up = y > 0 ? (out[to + x - row] ?? 0) : 0
      const corner = x >= colors && y > 0 ? (out[to + x - row - colors] ?? 0) : 0
      const guess = filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : filter === 4 ? paeth(left, up, corner) : 0
      out[to + x] = (value + guess) & 255
    }
  }
  return out
}
