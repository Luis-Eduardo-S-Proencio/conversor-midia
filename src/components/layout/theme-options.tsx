import { Moon, Sun } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Theme } from '../../app/theme'
import { Icon } from '../ui/Icon'

/** A escolha do tema nos dois menus (☰): lua e sol ao lado do nome. */
export const THEME_OPTIONS: ReadonlyArray<{ value: Theme; label: ReactNode }> = [
  { value: 'dark', label: <span className="flex items-center justify-center gap-2"><Icon icon={Moon} />Escuro</span> },
  { value: 'light', label: <span className="flex items-center justify-center gap-2"><Icon icon={Sun} />Claro</span> },
]
