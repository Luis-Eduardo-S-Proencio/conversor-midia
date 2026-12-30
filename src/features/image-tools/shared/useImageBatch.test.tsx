import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { useImageBatch } from './useImageBatch'

const LABELS = { action: 'Converter', progress: 'Convertendo', done: 'convertida', noun: 'Conversão' }

/** PNG do canvas: sempre RGBA, com ou sem um pedaço transparente. */
async function png(hole: boolean): Promise<File> {
  const canvas = new OffscreenCanvas(64, 48)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  context.fillStyle = '#336699'
  context.fillRect(0, 0, 64, 48)
  if (hole) context.clearRect(0, 0, 32, 24)
  return new File([await canvas.convertToBlob({ type: 'image/png' })], 'tela.png', { type: 'image/png' })
}

/** O PNG com o tipo de cor RGBA no cabeçalho, seja qual for o codificador do navegador. */
async function colorType(file: File): Promise<number> {
  return new Uint8Array(await file.arrayBuffer())[25] ?? -1
}

describe('transparência dos arquivos abertos', () => {
  it('vale a dos pixels, e não a que o cabeçalho do PNG permite', async () => {
    const { result, act } = await renderHook(() => useImageBatch(LABELS))
    const opaque = await png(false)
    expect(await colorType(opaque)).toBe(6)
    await act(() => result.current.addFiles([opaque]))
    await expect.poll(() => result.current.items[0]?.status, { timeout: 10_000 }).toBe('ready')
    expect(result.current.summary.hasTransparency).toBe(false)

    await act(async () => result.current.addFiles([await png(true)]))
    await expect.poll(() => result.current.items[1]?.status, { timeout: 10_000 }).toBe('ready')
    expect(result.current.summary.hasTransparency).toBe(true)
  })
})
