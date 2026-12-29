import { useId, type CSSProperties } from 'react'
import { FILTERS, svgMatrixValues, type ColorMatrix, type FilterId } from '../../core/video/effects'
import { ChoiceGrid } from '../ui/ChoiceGrid'
import { filterIdBase } from './filter-id'

/**
 * Filtros SVG de matriz de cor, para `filter: url(#id)`. Em sRGB, como o Worker faz a conta: sem isso, o SVG
 * misturaria as cores em RGB linear e a prévia não seria igual ao arquivo. Fica fora da tela, mas no
 * documento (o Firefox ignora filtros dentro de `display: none`).
 */
export function ColorFilterDefs({ filters }: { filters: readonly { id: string; matrix: ColorMatrix }[] }) {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" className="pointer-events-none absolute size-0 overflow-hidden">
      <defs>
        {filters.map(({ id, matrix }) => (
          <filter key={id} id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
            <feColorMatrix type="matrix" values={svgMatrixValues(matrix)} />
          </filter>
        ))}
      </defs>
    </svg>
  )
}

const TILE =
  'grid min-h-11 content-start gap-1 overflow-hidden rounded-md border bg-surface-2 p-0.5 pb-1 transition-colors duration-(--dur-2) ' +
  'border-border hover:pointer-fine:border-border-strong aria-checked:border-accent aria-checked:ring-2 aria-checked:ring-accent/40 forced-colors:aria-checked:outline'

interface FilterGridProps {
  value: FilterId
  onChange: (filter: FilterId) => void
  /** Quadro de exemplo de cada filtro: uma miniatura do que está sendo editado. */
  sample: CSSProperties
  /** Numa faixa que rola para o lado (painel baixo do celular). */
  row?: boolean
}

/** Os filtros prontos, iguais no Editar vídeo e no Editar imagem, cada um mostrado no próprio conteúdo. */
export function FilterGrid({ value, onChange, sample, row }: FilterGridProps) {
  const base = filterIdBase(useId())
  return (
    <>
      <ColorFilterDefs filters={FILTERS.filter((filter) => filter.id !== 'original').map((filter) => ({ id: `${base}-${filter.id}`, matrix: filter.matrix }))} />
      <ChoiceGrid<FilterId>
        label="Filtro"
        row={row}
        columns={4}
        value={value}
        onChange={onChange}
        optionClassName={TILE}
        options={FILTERS.map((filter) => ({
          value: filter.id,
          name: filter.name,
          content: () => (
            <>
              <span aria-hidden="true" className="block w-full rounded-sm bg-cover" style={{ ...sample, filter: filter.id === 'original' ? undefined : `url(#${base}-${filter.id})` }} />
              {/* O nome à vista: no celular não há a dica de passar o mouse. */}
              <span aria-hidden="true" className="truncate px-1 text-[11px] leading-4 font-medium text-fg">
                {filter.name}
              </span>
            </>
          ),
        }))}
      />
    </>
  )
}
