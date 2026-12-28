import { createContext, useContext } from 'react'

/** Pede para tocar em um ponto da foto e devolve a cor dele. */
export type PickColor = (use: (color: string) => void) => void

export const ColorPickContext = createContext<PickColor | null>(null)

/** O conta-gotas; `null` onde não há uma foto de onde tirar a cor. */
export const useColorPick = () => useContext(ColorPickContext)
