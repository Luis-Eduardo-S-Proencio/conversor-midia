/**
 * O Ampliar com IA usa a placa de vídeo (WebGPU) só no computador: é onde foi medido (`docs/medicao-ia.md`), e em
 * celular ou tablet a falta de memória fecharia a página sem dar chance de voltar ao processador. Conferido na página,
 * antes de perguntar sobre o download: o motor da placa de vídeo é outro arquivo, maior.
 */

interface GpuAdapter {
  info?: { isFallbackAdapter?: boolean }
  /** Onde ficava antes de passar para `info`. */
  isFallbackAdapter?: boolean
}

export interface GpuHost {
  /** Mouse ou touchpad como ponteiro principal: um computador. */
  finePointer: boolean
  gpu?: { requestAdapter(options?: { powerPreference?: 'high-performance' }): Promise<GpuAdapter | null> }
}

/** Há uma placa de vídeo de verdade? (A "de reserva" é o próprio processador fingindo ser uma: mais lenta que as linhas.) */
export async function hasUsableGpu({ finePointer, gpu }: GpuHost): Promise<boolean> {
  if (!finePointer || !gpu) return false
  try {
    const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' })
    return adapter !== null && !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter ?? false)
  } catch (error) {
    if (import.meta.env.DEV) console.warn('Placa de vídeo indisponível:', error)
    return false
  }
}

let usable: Promise<boolean> | undefined

/** A resposta para este navegador, conferida uma vez por visita. */
export function canUseGpu(): Promise<boolean> {
  usable ??= hasUsableGpu({ finePointer: window.matchMedia('(pointer: fine)').matches, gpu: (navigator as { gpu?: GpuHost['gpu'] }).gpu })
  return usable
}
