/*
 * Tema escolhido pela pessoa, aplicado antes da primeira pintura: sem isso, quem escolheu o claro veria a página
 * escura por um instante a cada abertura. Script comum e pequeno, no <head> (a CSP não aceita script embutido).
 * A troca depois de aberta fica em src/app/theme.ts, que usa a mesma chave e os mesmos valores.
 */
;(function () {
  var theme = null
  try {
    theme = localStorage.getItem('media-tools:tema')
  } catch {
    // Armazenamento bloqueado (modo privado de alguns navegadores): fica o padrão, escuro. Nada a avisar.
  }
  if (theme !== 'light') return
  var root = document.documentElement
  root.setAttribute('data-theme', 'light')
  var color = document.querySelector('meta[name="theme-color"]')
  if (color) color.setAttribute('content', '#f5f5f7')
  var scheme = document.querySelector('meta[name="color-scheme"]')
  if (scheme) scheme.setAttribute('content', 'light')
})()
