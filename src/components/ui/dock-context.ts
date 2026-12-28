import { createContext, useContext } from 'react'

export interface DockValue {
  /** Onde o controle da opção aberta aparece. */
  control: HTMLElement | null
  /** Onde ficam as ações do que está selecionado. */
  actions: HTMLElement | null
  open: string | null
  setOpen: (key: string | null) => void
  folder: string | null
  setFolder: (name: string | null) => void
  /** De que linha é o botão: a mesma opção ("Cor") pode existir nas duas. */
  scope: 'panel' | 'selection'
}

export const DockContext = createContext<DockValue | null>(null)
export const DockSlotContext = createContext(false)

/** Dentro da barra do celular? Fora dela (computador, linha de cima, janelas), os controles são os de sempre. */
export const useDock = () => useContext(DockContext)
/** Na linha de cima da barra: pouca altura, então as grades viram uma faixa que rola para o lado. */
export const useDockSlot = () => useContext(DockSlotContext)
