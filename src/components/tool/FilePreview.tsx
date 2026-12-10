import { cx } from '../ui/cx'

interface FilePreviewProps {
  /** URL já criada por quem chama (quem cria a Object URL é responsável por revogá-la). */
  src: string
  alt: string
  /**
   * Cor de fundo que o resultado terá (ex.: branco ao converter transparência para JPG).
   * Sem ela, o quadriculado mostra a transparência. Em ambos os casos o fundo cobre só a imagem.
   */
  backdrop?: string
  /** O navegador não conseguiu mostrar a imagem (ex.: TIFF fora do Safari). */
  onError?: () => void
  className?: string
}

export function FilePreview({ src, alt, backdrop, onError, className }: FilePreviewProps) {
  return (
    // Presa no alto do celular (StickyStage), a prévia fica mais baixa: `--preview-max-h` e `--preview-min-h`.
    <div className={cx('grid min-h-[var(--preview-min-h,12rem)] place-items-center overflow-hidden rounded-lg border border-border bg-bg p-3', className)}>
      <img
        src={src}
        alt={alt}
        decoding="async"
        onError={onError}
        className={cx('max-h-[var(--preview-max-h,50dvh)] w-auto max-w-full object-contain', !backdrop && 'bg-checker')}
        style={backdrop ? { backgroundColor: backdrop } : undefined}
      />
    </div>
  )
}
