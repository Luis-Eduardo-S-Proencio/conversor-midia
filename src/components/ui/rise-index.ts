import type { CSSProperties } from 'react'

/** Índice do item para a entrada em cascata (`rise-in`): cada um entra 30 ms depois do anterior, até o sexto. */
export const riseIndex = (index: number) => ({ '--i': index }) as CSSProperties
