import type { SourceFormat } from '../../../core/image/formats'
import type { InspectedImage } from '../../../core/image/inspect'
import { batchLimitMessage } from '../../../core/image/messages'
import { samePercent } from '../../../core/operation'

/**
 * Estado de uma ferramenta de imagens em lote: só metadados. Os arquivos e os resultados (Blobs)
 * ficam fora do estado do React, em referências do hook, para não pesar nas renderizações.
 */

export type ItemStatus = 'inspecting' | 'ready' | 'rejected' | 'queued' | 'processing' | 'done' | 'failed'

export interface BatchOutputInfo {
  name: string
  size: number
  /** Observação sobre o resultado (ex.: "mantida a original"). */
  note?: string
  /** URL temporária do resultado, para ver como ficou; liberada quando o resultado é descartado. */
  url?: string
}

export interface BatchItem {
  id: string
  name: string
  size: number
  status: ItemStatus
  image?: InspectedImage
  thumbnailUrl?: string
  previewUrl?: string
  /** Motivo da recusa ou da falha, já em texto para o usuário. */
  message?: string
  output?: BatchOutputInfo
}

export interface BatchState {
  items: BatchItem[]
  /** Arquivos que não couberam no limite do lote. */
  notice?: string
  /**
   * Progresso do processamento em andamento. `partial`: quanto da imagem atual já foi feito, quando a ferramenta sabe
   * (a IA leva minutos por foto); `stage`: o nome da etapa, quando não é a de sempre ("Baixando o modelo").
   */
  run?: { total: number; completed: number; partial?: number; stage?: string }
  /** Quantas execuções já começaram: identifica a de agora. */
  runs: number
}

export const INITIAL_BATCH_STATE: BatchState = { items: [], runs: 0 }

export type BatchAction =
  /** `limit`: quantos arquivos a ferramenta usa por vez (a colagem, 9; as outras, sem número máximo). */
  | { type: 'added'; files: Array<{ id: string; name: string; size: number }>; overflow: number; limit: number }
  | { type: 'inspected'; id: string; image: InspectedImage }
  /**
   * `width` e `height`: medidas da imagem decodificada, já na posição em que aparece. `hasAlpha`: a transparência dos
   * pixels, quando o cabeçalho só diz que ela é possível (o PNG de um print costuma ter o canal, todo opaco).
   */
  | { type: 'previewed'; id: string; thumbnailUrl: string; previewUrl: string; width: number; height: number; hasAlpha?: boolean; notice?: string }
  | { type: 'rejected'; id: string; message: string }
  | { type: 'removed'; id: string }
  | { type: 'queued'; ids: string[] }
  | { type: 'processing'; id: string }
  | { type: 'progressed'; share: number; stage?: string }
  | { type: 'processed'; id: string; output: BatchOutputInfo }
  | { type: 'failed'; id: string; message: string }
  | { type: 'finished' }
  | { type: 'cancelled' }
  | { type: 'invalidated' }
  | { type: 'reset' }

function patch(state: BatchState, id: string, changes: Partial<BatchItem>): BatchState {
  return { ...state, items: state.items.map((item) => (item.id === id ? { ...item, ...changes } : item)) }
}

function advance(run: BatchState['run']): BatchState['run'] {
  return run && { total: run.total, completed: run.completed + 1 }
}

export function batchReducer(state: BatchState, action: BatchAction): BatchState {
  switch (action.type) {
    case 'added':
      return {
        ...state,
        items: [...state.items, ...action.files.map((file) => ({ ...file, status: 'inspecting' as const }))],
        notice: action.overflow > 0 ? batchLimitMessage(action.overflow, action.limit) : undefined,
      }
    case 'inspected':
      return patch(state, action.id, { image: action.image })
    case 'previewed':
      return {
        ...state,
        ...(action.notice && { notice: [state.notice, action.notice].filter(Boolean).join(' ') }),
        items: state.items.map((item) =>
          item.id === action.id
            ? {
                ...item,
                status: 'ready',
                thumbnailUrl: action.thumbnailUrl,
                previewUrl: action.previewUrl,
                // O Worker decodifica do mesmo jeito ao processar: estas são as medidas reais. O cabeçalho
                // de PNG e WEBP não informa a orientação, e o tamanho final depende dela.
                image: item.image && { ...item.image, width: action.width, height: action.height, ...(action.hasAlpha !== undefined && { hasAlpha: action.hasAlpha }) },
              }
            : item,
        ),
      }
    case 'rejected':
      return patch(state, action.id, { status: 'rejected', message: action.message })
    case 'removed':
      return { ...state, items: state.items.filter((item) => item.id !== action.id) }
    case 'queued':
      return {
        ...state,
        notice: undefined,
        run: { total: action.ids.length, completed: 0 },
        runs: state.runs + 1,
        // Quem falhou antes e volta para a fila começa sem o aviso da vez passada.
        items: state.items.map((item) => (action.ids.includes(item.id) ? { ...item, status: 'queued', message: undefined } : item)),
      }
    case 'processing':
      return { ...patch(state, action.id, { status: 'processing' }), run: state.run && { total: state.run.total, completed: state.run.completed } }
    case 'progressed':
      // A mesma porcentagem da mesma etapa: o mesmo estado, sem nova renderização.
      if (!state.run || (state.run.partial !== undefined && state.run.stage === action.stage && samePercent(state.run.partial, action.share))) return state
      return { ...state, run: { total: state.run.total, completed: state.run.completed, partial: Math.min(1, Math.max(0, action.share)), ...(action.stage && { stage: action.stage }) } }
    case 'processed':
      return { ...patch(state, action.id, { status: 'done', output: action.output }), run: advance(state.run) }
    case 'failed':
      return { ...patch(state, action.id, { status: 'failed', message: action.message }), run: advance(state.run) }
    case 'finished':
      return { ...state, run: undefined }
    case 'cancelled':
      return {
        ...state,
        run: undefined,
        items: state.items.map((item) =>
          item.status === 'queued' || item.status === 'processing' ? { ...item, status: 'ready' } : item,
        ),
      }
    case 'invalidated':
      return {
        ...state,
        items: state.items.map((item) => (item.status === 'done' ? { ...item, status: 'ready', output: undefined } : item)),
      }
    case 'reset':
      return { ...INITIAL_BATCH_STATE, runs: state.runs }
  }
}

export interface BatchSummary {
  inspecting: number
  ready: number
  done: number
  failed: number
  isProcessing: boolean
  /** Há algo para processar (inclusive o que falhou: dá para tentar de novo) e nada sendo preparado. */
  canStart: boolean
  /** O processamento terminou e há resultados para baixar. */
  hasResults: boolean
  hasTransparency: boolean
  formats: SourceFormat[]
}

export function summarizeBatch(items: readonly BatchItem[]): BatchSummary {
  const count = (status: ItemStatus) => items.filter((item) => item.status === status).length
  const inspecting = count('inspecting')
  const ready = count('ready')
  const done = count('done')
  const isProcessing = items.some((item) => item.status === 'queued' || item.status === 'processing')
  const valid = items.filter((item) => item.status !== 'rejected' && item.image)
  return {
    inspecting,
    ready,
    done,
    failed: count('failed'),
    isProcessing,
    canStart: ready + count('failed') > 0 && inspecting === 0 && !isProcessing,
    hasResults: done > 0 && ready === 0 && inspecting === 0 && !isProcessing,
    hasTransparency: valid.some((item) => item.image?.hasAlpha),
    formats: valid.flatMap((item) => (item.image ? [item.image.format] : [])),
  }
}
