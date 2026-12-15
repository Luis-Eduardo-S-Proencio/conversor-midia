/**
 * O Início em formato de aplicativo é só do celular: tela de toque com o lado menor abaixo de 768 px, em pé ou
 * deitado. O computador (mouse), mesmo com a janela estreita, e o tablet ficam com o Início do computador, como o
 * usuário pediu em 15/12/2026. Os testes E2E usam a mesma regra.
 */
export const PHONE_HOME = '(pointer: coarse) and (width < 48rem), (pointer: coarse) and (height < 48rem)'
