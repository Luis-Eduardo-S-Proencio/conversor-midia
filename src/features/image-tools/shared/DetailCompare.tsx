import { useState, type ReactNode } from 'react'
import { DetailMap, DetailTile, type Center } from '../../../components/tool/DetailParts'
import { useTileSize } from '../../../components/tool/useTileSize'
import { DETAIL_CENTER, clampCenter, detailArea, type DetailView } from '../../../core/image/detail'
import type { Dimensions } from '../../../core/image/resize'
import { useDetail, type DetailRecipe, type DetailState } from './useDetail'

interface DetailCompareProps {
  /** Identifica a foto; trocar de foto volta ao centro (use como `key` também). */
  photo: string
  name: string
  file: File | undefined
  previewUrl: string
  backdrop?: string
  /** Medidas do resultado. */
  size: Dimensions
  recipe: DetailRecipe
  /** O que dizer do resultado inteiro (ex.: o tamanho do arquivo). */
  summary?: (state: DetailState) => ReactNode
}

/**
 * Antes e depois em tamanho real, antes de processar: a foto inteira mostra de onde vem o pedaço, e os dois pedaços
 * saem do mesmo caminho do arquivo final. Reduzida para caber na tela, a diferença de nitidez ou de compressão não
 * apareceria.
 */
export function DetailCompare({ photo, name, file, previewUrl, backdrop, size, recipe, summary }: DetailCompareProps) {
  const [center, setCenter] = useState<Center>(DETAIL_CENTER)
  const { ref, tile } = useTileSize()
  const view: DetailView | null = tile && { ...center, ...tile }
  const state = useDetail(photo, file, recipe, view)
  const { detail, stale, busy, error } = state
  const area = view ? detailArea(size, view) : { x: 0, y: 0, ...size }

  return (
    <div className="grid min-w-0 gap-3">
      <DetailMap
        src={previewUrl}
        alt={`Pré-visualização de ${name}`}
        backdrop={backdrop}
        size={size}
        area={area}
        center={center}
        onMove={(next) => setCenter(clampCenter(next, size, area))}
      />
      {summary?.(state)}
      <div ref={ref} role="group" aria-label="Antes e depois em tamanho real" aria-busy={busy} className="grid grid-cols-2 gap-2">
        <DetailTile title="Antes" label={`Antes: detalhe de ${name}`} bitmap={detail?.before} stale={false} />
        <DetailTile title={stale && detail ? 'Depois (atualizando…)' : 'Depois'} label={`Depois: detalhe de ${name}`} bitmap={detail?.after} stale={stale} />
      </div>
      {error && !stale ? (
        <p className="text-sm text-danger">{error}</p>
      ) : (
        <p className="text-xs text-fg-subtle">Em tamanho real. Toque na foto ou arraste a marca para ver outra parte.</p>
      )}
    </div>
  )
}
