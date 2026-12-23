/**
 * O Início em formato de aplicativo é só do celular: tela de toque com o lado menor abaixo de 768 px, em pé ou
 * deitado. O computador (mouse), mesmo com a janela estreita, e o tablet ficam com o Início do computador, como o
 * usuário pediu em 15/12/2026. Os testes E2E usam a mesma regra.
 */
export const PHONE_HOME = '(pointer: coarse) and (width < 48rem), (pointer: coarse) and (height < 48rem)'

/** O celular em pé (menos de 768 px de largura): a marca fica no meio do cabeçalho, sem a navegação ao lado. */
export const PHONE_UPRIGHT = '(pointer: coarse) and (width < 48rem)'

/** Quanto o Início do celular rola até a marca grande (`PhoneBrand`) sumir por baixo do cabeçalho, em px. */
export const BRAND_PASSED = 46

/** Quanto o Início do computador rola até a pesquisa dele sumir por baixo do cabeçalho, que passa a mostrar a própria, em px. */
export const HOME_SEARCH_PASSED = 330
