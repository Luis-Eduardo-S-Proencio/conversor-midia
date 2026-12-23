import type { Theme } from '../../app/theme'

/**
 * O Início em esqueleto, nas cores do tema que a opção liga (e não nas do tema atual): só blocos, sem marca nem texto,
 * como o usuário pediu em 23/12/2026.
 */
export function ThemeWireframe({ theme }: { theme: Theme }) {
  const [base, line, block] = theme === 'dark'
    ? ['fill-(--wire-dark-base)', 'fill-(--wire-dark-line)', 'fill-(--wire-dark-block)']
    : ['fill-(--wire-light-base)', 'fill-(--wire-light-line)', 'fill-(--wire-light-block)']
  return (
    <svg viewBox="0 0 140 92" aria-hidden="true" focusable="false" className="block w-full">
      <rect width="140" height="92" className={base} />
      <rect x="10" y="9" width="8" height="8" rx="2.5" className={line} />
      <rect x="22" y="11" width="18" height="4" rx="2" className={line} />
      <rect x="58" y="8" width="46" height="10" rx="5" className={block} />
      <rect x="112" y="8" width="18" height="10" rx="5" className={block} />
      <rect x="10" y="30" width="54" height="6" rx="3" className={line} />
      <rect x="10" y="40" width="38" height="6" rx="3" className={line} />
      <rect x="10" y="53" width="62" height="10" rx="4" className={block} />
      <rect x="82" y="28" width="48" height="35" rx="5" className={block} />
      {[10, 41, 72, 103].map((x) => (
        <rect key={x} x={x} y="71" width="27" height="28" rx="4" className={block} />
      ))}
    </svg>
  )
}
