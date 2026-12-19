import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { CompareView } from '../../../components/tool/CompareView'
import { DetailMap, DetailTile, type Center } from '../../../components/tool/DetailParts'
import { useTileSize } from '../../../components/tool/useTileSize'
import { BusyNote } from '../../../components/ui/BusyNote'
import { IconButton } from '../../../components/ui/Button'
import { DETAIL_CENTER, clampCenter, type DetailView } from '../../../core/image/detail'
import { PdfPreview } from '../../kit/PdfPreview'
import { ResultView } from '../../kit/ResultView'
import type { ResultPreviewProps } from '../../kit/types'
import { usePdfDetail } from './usePdfDetail'

/** O que o Comprimir PDF devolve além do arquivo. */
export interface CompressExtra {
  /** Nada diminuiria: o original foi mantido. */
  kept: boolean
}

const isCompressExtra = (extra: unknown): extra is CompressExtra => typeof extra === 'object' && extra !== null && 'kept' in extra

interface PdfDetailCompareProps {
  original: Blob
  compressed: Blob
  name: string
}

/**
 * Antes e depois na resolução de impressão: a página inteira mostra de onde vem o pedaço, e os dois pedaços saem
 * do original e do comprimido. Reduzida para caber na tela, a perda nas fotos não apareceria.
 */
export function PdfDetailCompare({ original, compressed, name }: PdfDetailCompareProps) {
  const [page, setPage] = useState(1)
  const [center, setCenter] = useState<Center>(DETAIL_CENTER)
  const { ref, tile } = useTileSize()
  const view: DetailView | null = tile && { ...center, ...tile }
  const { pages, size, area, mapUrl, detail, busy, error } = usePdfDetail(original, compressed, page, view)
  const count = pages.length

  return (
    <div className="grid min-w-0 gap-3">
      {count > 1 && (
        <div className="flex items-center justify-between gap-2">
          <IconButton icon={ChevronLeft} label="Página anterior" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)} tooltipAlign="start" />
          <p aria-live="polite" className="text-sm text-fg-muted tabular-nums">
            Página {page} de {count}
          </p>
          <IconButton icon={ChevronRight} label="Próxima página" variant="secondary" disabled={page >= count} onClick={() => setPage(page + 1)} tooltipAlign="end" />
        </div>
      )}
      {size && mapUrl ? (
        <DetailMap
          src={mapUrl}
          alt={`Página ${page} de ${name}`}
          size={size}
          area={area ?? { x: 0, y: 0, ...size }}
          center={center}
          onMove={(next) => setCenter(area ? clampCenter(next, size, area) : next)}
        />
      ) : (
        !error && <div className="grid min-h-40 place-items-center rounded-lg border border-border bg-bg p-3"><BusyNote>Abrindo…</BusyNote></div>
      )}
      <div ref={ref} role="group" aria-label="Antes e depois na resolução de impressão" aria-busy={busy} className="grid grid-cols-2 gap-2">
        <DetailTile title="Antes" label={`Antes: detalhe da página ${page} de ${name}`} bitmap={detail?.before} stale={false} />
        <DetailTile title="Depois" label={`Depois: detalhe da página ${page} de ${name}`} bitmap={detail?.after} stale={false} />
      </div>
      {error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : (
        <p className="text-xs text-fg-subtle">Na resolução de impressão (300 DPI). Toque na página ou arraste a marca para ver outra parte.</p>
      )}
    </div>
  )
}

/** O resultado do Comprimir PDF: como ficou, o original e o antes e depois; com o original mantido, só ele. */
export function CompressResult<O, I>({ result, files }: ResultPreviewProps<O, I>) {
  const [item] = files
  const [output] = result.files
  if (!item || !output || !isCompressExtra(result.extra) || result.extra.kept) return <ResultView result={result} />
  return (
    <CompareView
      resultKey={output.url}
      result={<PdfPreview file={output.blob} name={output.name} />}
      original={<PdfPreview file={item.file} name={item.file.name} />}
      overlay={<PdfDetailCompare original={item.file} compressed={output.blob} name={item.file.name} />}
    />
  )
}
