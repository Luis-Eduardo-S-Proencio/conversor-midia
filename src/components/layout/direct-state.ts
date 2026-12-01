/** Marca da tela que foi a primeira aberta, mesmo depois de um redirecionamento (que troca a chave da entrada). */
export const DIRECT_STATE = { direct: true }

export const isDirect = (state: unknown): boolean => typeof state === 'object' && state !== null && (state as { direct?: unknown }).direct === true
