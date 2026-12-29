import { createContext, use, type Ref } from 'react'
import type { Operation } from '../../../core/operation'

/** O que a página das ferramentas de vídeo entrega à tela própria de uma delas: o processamento, o foco e o descarte já ligados. */
export interface VideoWorkspaceParts {
  operation: Operation | null
  resultHeading: Ref<HTMLHeadingElement>
  /** O resultado foi baixado ou compartilhado. */
  onSaved: () => void
  /** Volta à área de abrir, com o foco no botão. */
  onReset: () => void
}

export const VideoWorkspaceContext = createContext<VideoWorkspaceParts | null>(null)

export function useVideoWorkspace(): VideoWorkspaceParts {
  const parts = use(VideoWorkspaceContext)
  if (!parts) throw new Error('Fora de VideoToolPage')
  return parts
}
