import { useEffect, useRef, type ReactNode } from 'react'
import { BusyNote } from '../../components/ui/BusyNote'
import { cx } from '../../components/ui/cx'
import { usePdfPages } from './usePdfPages'

/** No lugar do desenho de uma página que não pôde ser mostrada. */
export function BrokenPage() {
  return (
    <span className="absolute inset-0 grid place-items-center p-3 text-center text-sm text-bg">Não foi possível exibir esta página.</span>
  )
}

interface LazyPageProps {
  /** Largura dividida pela altura. */
  ratio: number
  url: string | undefined
  alt: string
  /** Não pôde ser desenhada. */
  broken?: boolean
  onVisible: () => void
  className?: string
  children?: ReactNode
}

/** Uma página: o espaço dela já com a proporção certa, e o desenho quando chega perto da tela. */
export function LazyPage({ ratio, url, alt, broken = false, onVisible, className, children }: LazyPageProps) {
  const box = useRef<HTMLDivElement>(null)
  const notify = useRef(onVisible)
  useEffect(() => {
    notify.current = onVisible
  })
  useEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) notify.current()
      },
      { rootMargin: '300px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={box} className={cx('relative overflow-hidden bg-paper', className)} style={{ aspectRatio: ratio }}>
      {url ? <img src={url} alt={alt} decoding="async" draggable={false} className="size-full object-contain" /> : <span className="sr-only">{alt}</span>}
      {broken && <BrokenPage />}
      {children}
    </div>
  )
}

const SIDE = 1100

/**
 * PDF na tela, com todas as páginas, numa área que rola. `short`: dentro do painel de exportar, onde a prévia alta
 * empurrava o Baixar para fora da vista. Ali a altura é a mesma desde o começo: crescendo com a chegada das páginas, o
 * Baixar descia debaixo do cursor, e o clique caía em Alterar opções.
 */
export function PdfPreview({ file, name, short = false }: { file: Blob; name: string; short?: boolean }) {
  const { pages, urls, request, broken, failed } = usePdfPages(file, SIDE)
  if (failed) {
    return (
      <div className={cx('grid min-h-48 place-items-center rounded-lg border border-border bg-bg p-6 text-center text-sm text-fg-muted', short && 'h-[40dvh]')}>
        <p>Não é possível exibir este PDF aqui. Baixe o arquivo para ver o resultado.</p>
      </div>
    )
  }
  return (
    <section aria-label={`Páginas de ${name}`} tabIndex={0} className={cx('flex min-h-48 flex-col items-center gap-4 overflow-y-auto rounded-lg border border-border bg-bg p-3 sm:p-4', short ? 'h-[40dvh]' : 'max-h-[70dvh]')}>
      {pages.length === 0 && <BusyNote className="my-auto">Abrindo a prévia…</BusyNote>}
      {pages.map((page, index) => (
        <LazyPage
          key={index}
          ratio={page.width / page.height}
          url={urls.get(index + 1)}
          alt={`Página ${index + 1} de ${pages.length}`}
          broken={broken.has(index + 1)}
          onVisible={() => request(index + 1)}
          className="w-full max-w-2xl shrink-0 rounded-sm first:mt-auto last:mb-auto"
        />
      ))}
    </section>
  )
}
