// Só para medir: o site com limite de 20 fotos e uma grade de 4 × 5. O código do projeto não muda.
import { mergeConfig, type UserConfig } from 'vite'
import base from '../../../vite.config.ts'

const vinte = {
  name: 'vinte-fotos',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!/core[\\/]image[\\/]collage\.ts$/.test(id)) return
    const changed = code
      .replace('maxPhotos: 15', 'maxPhotos: 20')
      .replace(/(\n  15: \[)/, "\n  20: [{ id: '20-teste', name: 'Teste', cells: rows(grid(5, 4)) }],$1")
    if (!changed.includes('maxPhotos: 20') || !changed.includes('20-teste')) throw new Error('A troca para 20 fotos não achou o texto esperado')
    return changed
  },
}

export default mergeConfig(base as UserConfig, { plugins: [vinte] })
