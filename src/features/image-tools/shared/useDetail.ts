import { useEffect, useRef, useState } from 'react'
import type { DetailView } from '../../../core/image/detail'
import { processingErrorMessage } from '../../../core/image/messages'
import { ImageJobError, createImageWorkerClient, isAbortError } from '../../../workers/image-client'
import type { DetailJob, DetailOutput } from '../../../workers/image-protocol'

export type DetailRecipe = DetailJob['recipe']

export interface DetailState {
  /** O último pedaço pronto. */
  detail: DetailOutput | null
  /** O pedaço (ou o erro) é o de uma escolha anterior: o da atual ainda está saindo. */
  stale: boolean
  /** Falta sair alguma coisa: a escolha atual ou só outra parte da foto. */
  busy: boolean
  error: string
}

/** Espera entre mudanças seguidas de um controle deslizante: gravar uma foto inteira a cada passo não adianta. */
const SETTLE_MS = 200

interface Request {
  recipeKey: string
  viewKey: string
}

interface Answer extends Request {
  detail: DetailOutput | null
  error: string
}

/** Um pedido por vez: enquanto um sai, só o último espera. A foto fica aberta num Worker só dela. */
function createRenderer(photo: string, file: File, answer: (next: Answer) => void) {
  const client = createImageWorkerClient()
  let wanted: Request | null = null
  let running = false
  let disposed = false

  async function run() {
    running = true
    while (wanted && !disposed) {
      const request: Request = wanted
      wanted = null
      try {
        const detail = await client.run({ kind: 'detail', photo, file, recipe: JSON.parse(request.recipeKey) as DetailRecipe, view: JSON.parse(request.viewKey) as DetailView })
        if (disposed) {
          detail.before.close()
          detail.after.close()
        } else answer({ ...request, detail, error: '' })
      } catch (error) {
        if (disposed || isAbortError(error)) break
        answer({ ...request, detail: null, error: processingErrorMessage(error instanceof ImageJobError ? error.code : 'unexpected') })
      }
    }
    running = false
  }

  return {
    request(next: Request) {
      wanted = next
      if (!running) void run()
    },
    dispose() {
      disposed = true
      client.dispose()
    },
  }
}

/** O detalhe em tamanho real da foto, pelo mesmo caminho do arquivo final. `view` sem medida ainda: nada é pedido. */
export function useDetail(photo: string, file: File | undefined, recipe: DetailRecipe, view: DetailView | null): DetailState {
  const [last, setLast] = useState<Answer | null>(null)
  const renderer = useRef<ReturnType<typeof createRenderer> | null>(null)
  const askedRecipe = useRef('')
  // Em texto: as opções e a parte mostrada são objetos novos a cada desenho da tela, com o mesmo conteúdo.
  const recipeKey = JSON.stringify(recipe)
  const viewKey = view && JSON.stringify(view)

  useEffect(() => {
    if (!file) return
    let shown: DetailOutput | null = null
    const release = () => {
      shown?.before.close()
      shown?.after.close()
      shown = null
    }
    const opened = createRenderer(photo, file, (next) => {
      release() // a tela já copiou as imagens de antes para os quadros dela
      shown = next.detail
      setLast(next)
    })
    renderer.current = opened
    return () => {
      opened.dispose()
      renderer.current = null
      askedRecipe.current = ''
      release()
      setLast(null)
    }
  }, [photo, file])

  useEffect(() => {
    if (viewKey === null) return
    const ask = () => {
      askedRecipe.current = recipeKey
      renderer.current?.request({ recipeKey, viewKey })
    }
    // Mover a parte mostrada (ou a primeira vez) é na hora; mudar as opções espera o controle parar.
    if (askedRecipe.current === recipeKey || askedRecipe.current === '') {
      ask()
      return
    }
    const timer = window.setTimeout(ask, SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [photo, file, recipeKey, viewKey])

  const stale = last?.recipeKey !== recipeKey
  return { detail: last?.detail ?? null, stale, busy: stale || last.viewKey !== viewKey, error: last?.error ?? '' }
}
