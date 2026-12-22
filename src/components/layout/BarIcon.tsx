import type { CSSProperties, ReactNode } from 'react'
import type { Category } from '../../app/tool-catalog'

interface Shape {
  body: ReactNode
  /** As linhas de dentro, vazadas no corpo: por elas aparece o vidro. */
  cut?: ReactNode
  /** Desenho só de linhas, sem corpo para encher. */
  lines?: boolean
}

/** Os mesmos desenhos do Lucide usados no resto do site, na versão cheia. */
const SHAPES: Record<Category | 'all', Shape> = {
  all: {
    body: (
      <>
        <rect width="7" height="7" x="3" y="3" rx="1.6" />
        <rect width="7" height="7" x="14" y="3" rx="1.6" />
        <rect width="7" height="7" x="14" y="14" rx="1.6" />
        <rect width="7" height="7" x="3" y="14" rx="1.6" />
      </>
    ),
  },
  image: {
    body: <rect width="18" height="18" x="3" y="3" rx="2.4" />,
    cut: (
      <>
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
      </>
    ),
  },
  video: {
    body: <rect width="18" height="18" x="3" y="3" rx="2.4" />,
    cut: <path d="M7 3v18M3 7.5h4M3 12h18M3 16.5h4M17 3v18M17 7.5h4M17 16.5h4" />,
  },
  document: {
    body: <path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" />,
    cut: <path d="M14 2v5a1 1 0 0 0 1 1h5M10 9H8M16 13H8M16 17H8" />,
  },
  audio: { body: <path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3" />, lines: true },
  utility: {
    body: (
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z" />
    ),
  },
}

const ROUND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const

interface BarIconProps {
  /** Sem categoria, é a aba "Todas". */
  category?: Category
  active: boolean
}

/**
 * Ícone cheio da barra de baixo do celular: na cor do texto do link e, na aba aberta, no degradê dela (`--bar-*-start`
 * e `--bar-*-end`, em tokens.css). Decorativo: o nome fica no link. Uma barra por tela, então os `id` são fixos.
 */
export function BarIcon({ category, active }: BarIconProps) {
  const name = category ?? 'all'
  const { body, cut, lines = false } = SHAPES[name]
  const paint = active ? `url(#bar-${name})` : 'currentColor'
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      className="size-5.75 shrink-0"
      style={{ '--bar-start': `var(--bar-${name}-start)`, '--bar-end': `var(--bar-${name}-end)` } as CSSProperties}
    >
      <linearGradient id={`bar-${name}`} gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21">
        <stop offset="0.1" className="[stop-color:var(--bar-start)] forced-colors:[stop-color:LinkText]" />
        <stop offset="0.9" className="[stop-color:var(--bar-end)] forced-colors:[stop-color:LinkText]" />
      </linearGradient>
      {cut && (
        <mask id={`bar-${name}-cut`} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
          <rect width="24" height="24" fill="#fff" />
          <g fill="none" stroke="#000" strokeWidth={1.7} {...ROUND}>
            {cut}
          </g>
        </mask>
      )}
      <g data-shape="" mask={cut ? `url(#bar-${name}-cut)` : undefined} fill={lines ? 'none' : paint} stroke={paint} strokeWidth={lines ? 2.5 : 1.4} {...ROUND}>
        {body}
      </g>
    </svg>
  )
}
