/**
 * Os modelos de inteligência artificial que o site serve, cada um numa revisão fixa do repositório de origem no
 * Hugging Face. O build baixa estes arquivos e confere cada impressão digital (`scripts/model-build.ts`); o site os
 * serve em `/modelos/<id>/`, e o navegador guarda os que uma ferramenta usa depois que a pessoa aceita o tamanho
 * (`workers/models/model-store.ts`). Hoje: os do Transcrever áudio, o do Remover fundo e os do Melhorar imagem.
 */
import { SPEECH_PACKS } from './audio/speech-models.ts'
import { BACKGROUND_MODEL } from './image/background-model.ts'
import { UPSCALE_MODELS } from './image/upscale-model.ts'

export interface ModelFile {
  /** Caminho dentro do modelo, igual ao do repositório de origem. */
  path: string
  bytes: number
  sha256: string
}

export interface ModelPack {
  /** Pasta em `/modelos/`: muda junto com a revisão, para nunca misturar arquivos de versões diferentes no cache. */
  id: string
  repo: string
  revision: string
  files: readonly ModelFile[]
}

/** Todos: o que não estiver aqui sai de `public/modelos/` no build e do cache do aparelho. */
export const ALL_MODEL_PACKS: readonly ModelPack[] = [...SPEECH_PACKS, BACKGROUND_MODEL, ...UPSCALE_MODELS]

/** Onde o site serve os modelos (fora de `/assets/`: nem a instalação do service worker nem o cache das versões os guardam). */
export const MODELS_PATH = '/modelos/'

export const modelFileUrl = (pack: ModelPack, path: string) => `${MODELS_PATH}${pack.id}/${path}`

export const packBytes = (pack: ModelPack) => pack.files.reduce((sum, file) => sum + file.bytes, 0)
