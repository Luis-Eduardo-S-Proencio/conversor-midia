import type { Ref } from 'react'
import type { FilmView } from '../../../core/video/gif-range'

/** A linha que anda com o vídeo. O tempo entra por `--at`, escrito a cada quadro da tela sem passar pelo React. */
export function Playhead({ ref, view, hidden }: { ref: Ref<HTMLSpanElement>; view: FilmView; hidden: boolean }) {
  return (
    <span
      ref={ref}
      aria-hidden="true"
      hidden={hidden}
      className="pointer-events-none absolute -inset-y-1 z-10 -ml-px w-0.75 rounded-full bg-fg shadow-[0_0_0_1px_var(--color-bg)]"
      style={{ left: `calc((var(--at, -1000) - ${view.from}) / ${view.span} * 100%)` }}
    />
  )
}
