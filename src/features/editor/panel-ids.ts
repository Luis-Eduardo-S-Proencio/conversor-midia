/* Ligações entre a aba e o painel, para o leitor de tela. */

export const tabId = (baseId: string, id: string) => `${baseId}-aba-${id}`
export const panelId = (baseId: string) => `${baseId}-painel`
