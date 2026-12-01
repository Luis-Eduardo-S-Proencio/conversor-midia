/** Base dos ids dos filtros de cor: o `useId` devolve caracteres que não valem num `url(#…)` do CSS. */
export const filterIdBase = (id: string) => `fx-${id.replace(/[^\w-]/g, '')}`
