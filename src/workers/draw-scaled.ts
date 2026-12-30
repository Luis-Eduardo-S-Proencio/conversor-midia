/** Reduzir (ou ampliar) num canvas, comum aos Workers de imagem. */

export interface Area {
  x: number
  y: number
  width: number
  height: number
}

interface Surface {
  canvas: OffscreenCanvas
  context: OffscreenCanvasRenderingContext2D
}

let oneStepDownscale: boolean | undefined

/**
 * O motor reduz bem num passo só? Com `imageSmoothingQuality = 'high'`, o Chromium tira a média dos
 * pixels; o Firefox, que não tem essa opção, cria listras falsas (moiré). Reduzir uma vez listras de
 * 1 px revela o comportamento, como a sonda do WEBP, sem depender do nome do navegador.
 */
function downscalesInOneStep(): boolean {
  oneStepDownscale ??= (() => {
    try {
      const source = new OffscreenCanvas(100, 8)
      const sourceContext = source.getContext('2d')
      const target = new OffscreenCanvas(13, 1)
      const context = target.getContext('2d', { willReadFrequently: true })
      if (!sourceContext || !context) return false
      sourceContext.fillStyle = '#000000'
      sourceContext.fillRect(0, 0, 100, 8)
      sourceContext.fillStyle = '#ffffff'
      for (let x = 1; x < 100; x += 2) sourceContext.fillRect(x, 0, 1, 8)
      context.imageSmoothingQuality = 'high'
      context.drawImage(source, 0, 0, 13, 1)
      const { data } = context.getImageData(0, 0, 13, 1)
      for (let index = 0; index < data.length; index += 4) if (Math.abs((data[index] ?? 0) - 128) > 24) return false
      return true
    } catch {
      return false // na dúvida, reduz em etapas: mais lento, mas sem listras
    }
  })()
  return oneStepDownscale
}

/**
 * Desenha `source` no retângulo `area`, reduzindo ou ampliando. Onde um passo só cria listras falsas
 * (Firefox), reduções fortes passam por etapas de metade: a cada metade, qualquer motor tira a média
 * dos pixels. Cada etapa ocupa um quarto da memória da anterior e é liberada em seguida.
 * `crop` é a parte de `source` que entra (sem ela, a imagem inteira): sai direto dela, sem uma cópia no meio.
 */
export function drawScaled(source: ImageBitmap | OffscreenCanvas, context: OffscreenCanvasRenderingContext2D, area: Area, createSurface: (width: number, height: number) => Surface, crop?: Area): void {
  const { x, y, width, height } = area
  const part = crop ?? { x: 0, y: 0, width: source.width, height: source.height }
  if (downscalesInOneStep()) {
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, part.x, part.y, part.width, part.height, x, y, width, height)
    return
  }
  let step: OffscreenCanvas | undefined
  try {
    for (;;) {
      const current = step ? { x: 0, y: 0, width: step.width, height: step.height } : part
      const stepWidth = current.width >= width * 2 ? Math.round(current.width / 2) : current.width
      const stepHeight = current.height >= height * 2 ? Math.round(current.height / 2) : current.height
      if (stepWidth === current.width && stepHeight === current.height) break
      const next = createSurface(stepWidth, stepHeight)
      next.context.imageSmoothingQuality = 'high'
      next.context.drawImage(step ?? source, current.x, current.y, current.width, current.height, 0, 0, stepWidth, stepHeight)
      if (step) step.width = step.height = 0
      step = next.canvas
    }
    context.imageSmoothingQuality = 'high'
    const last = step ? { x: 0, y: 0, width: step.width, height: step.height } : part
    context.drawImage(step ?? source, last.x, last.y, last.width, last.height, x, y, width, height)
  } finally {
    if (step) step.width = step.height = 0
  }
}
