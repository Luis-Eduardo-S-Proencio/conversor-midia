import type { PixelSource } from '../core/image/encode/pixels'
import { PNG_END, planPng, pngChunk, pngHeader, pngScanlines, type PngOptions, type PngPlan } from '../core/image/encode/png'

/**
 * PNG próprio (`core/image/encode/png`) comprimido pelo `CompressionStream` do navegador, em fluxo: cada
 * pedaço comprimido vira um bloco IDAT, e a imagem nunca fica inteira na memória outra vez.
 */
export async function encodePngStream(source: PixelSource, options: PngOptions = {}, plan: PngPlan = planPng(source, options)): Promise<Blob> {
  const deflate = new CompressionStream('deflate') // formato zlib, o que o PNG pede
  const writer = deflate.writable.getWriter()
  const blocks: Blob[] = []
  const collecting = (async () => {
    const reader = deflate.readable.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      blocks.push(new Blob([pngChunk('IDAT', value)]))
    }
  })()
  const writing = (async () => {
    try {
      for (const scanlines of pngScanlines(source, plan)) await writer.write(scanlines)
      await writer.close()
    } catch (error) {
      await writer.abort(error) // encerra a compressão: a leitura acima também termina com erro
      throw error
    }
  })()
  await Promise.all([writing, collecting])
  return new Blob([pngHeader(source.width, source.height, plan), ...blocks, PNG_END], { type: 'image/png' })
}
