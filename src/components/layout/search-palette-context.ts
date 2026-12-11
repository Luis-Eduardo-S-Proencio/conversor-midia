import { createContext, useContext } from 'react'

/** Abre o painel de pesquisa (Ctrl+Espaço) de qualquer ponto do site; a casca do app (AppShell) é quem o tem. */
export const SearchPaletteContext = createContext<() => void>(() => {})

export const useOpenSearch = () => useContext(SearchPaletteContext)
