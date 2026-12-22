/**
 * Tema claro ou escuro (o padrão). A escolha fica no aparelho (`localStorage`) e vale para as outras abas abertas.
 * `public/tema.js` aplica a escolha guardada antes da primeira pintura; aqui fica a troca com a página aberta.
 */
import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { INK_MS, inkFrames } from './theme-ink'
import waveUrl from '../assets/onda.svg?url'
import { canSplash, splash, type Splash } from './theme-splash'

export type Theme = 'dark' | 'light'

export const THEME_KEY = 'media-tools:tema'

/** Cor da barra do navegador (meta theme-color) em cada tema: o fundo da página. */
export const BAR_COLOR: Record<Theme, string> = { dark: '#0b0b0d', light: '#f5f5f7' }

/** O tom do meio da tinta em cada tema; o mesmo valor de `--ink-inner` (o do tema novo, antes de ele estar valendo). */
export const INK_INNER: Record<Theme, string> = { dark: '#4c1d95', light: '#c4b5fd' }

/** Quanto dura a troca das cores sem a tinta; o mesmo valor de `--dur-3`. */
const SWITCH_MS = 320

const CHANGE = 'media-tools:tema'

export function currentTheme(): Theme {
  return document.documentElement.dataset['theme'] === 'light' ? 'light' : 'dark'
}

function apply(theme: Theme): void {
  const root = document.documentElement
  if (theme === 'light') root.dataset['theme'] = 'light'
  else delete root.dataset['theme']
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[theme])
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme)
  window.dispatchEvent(new Event(CHANGE))
}

let switching = 0
/** Conta as trocas com tinta: a de antes, ainda em curso, não mexe no que é da nova. */
let inkRun = 0
/** As animações da tinta em curso, uma por camada. */
let ink: Animation[] = []

/**
 * Terminadas, as animações continuariam valendo (`fill: both`) e cobririam a tela de uma vez no começo da troca
 * seguinte, que usa as mesmas camadas (visto no Firefox e no WebKit).
 */
function clearInk(): void {
  for (const animation of ink) animation.cancel()
  ink = []
}

/** Folga do raio: no celular, a imagem da transição inclui a faixa da barra de endereço, que a janela não conta. */
const INK_SLACK = 120

/** As camadas, de fora para dentro: as duas primeiras são cor (base.css, `.theme-ink`), e a última, o tema novo. */
const INK_PARTS = ['group', 'image-pair', 'new'] as const

/**
 * A onda do celular (22/12/2026, a pedido): 1,1 s (com 0,7 s, ela despencava). A curva freia aos poucos, para a onda
 * chegar ao pé da tela ainda devagar: a parte que passa da tela (a folga) é curta.
 */
const WAVE_MS = 1100
const WAVE_EASING = 'cubic-bezier(.3, 0, .25, 1)'

// A borda da onda é uma imagem: guardada desde já, para a primeira troca não começar sem ela.
if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) new Image().src = waveUrl

/**
 * A página antiga desce como uma cortina, com a borda em onda e a faixa da marca, e deixa a nova parada embaixo. Só
 * `transform`: a janela da antiga (o grupo, que recorta o que sai dele) desce, e a imagem dentro dela sobe o mesmo
 * tanto, para ficar parada na tela. A tinta que revela, que recortava a tela a cada quadro, travava o celular.
 */
function waveFrames(): Array<[Keyframe[], string]> {
  const travel = window.innerHeight + INK_SLACK
  return [
    [[{ transform: 'none' }, { transform: `translateY(${travel}px)` }], '::view-transition-group(root)'],
    [[{ transform: 'none' }, { transform: `translateY(${-travel}px)` }], '::view-transition-old(root)'],
  ]
}

/** De onde a tinta sai (o meio do controle tocado) e até onde precisa ir para cobrir a tela. */
function inkArea(from: Element) {
  const box = from.getBoundingClientRect()
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  const { innerWidth: width, innerHeight: height } = window
  return { x, y, width, height, radius: Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) }
}

/** A tinta em curso no toque e, até a tela ficar coberta, o tema que ela vai pôr no lugar. */
let current: { ink: Splash; waiting: Theme | null } | null = null

/** O Safari não tem `requestIdleCallback`: lá, um instante depois. */
const whenIdle = (task: () => void) => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(task, { timeout: 1000 })
  else setTimeout(task, 200)
}

/** No celular e no tablet: a tinta cobre a tela, o tema troca por baixo dela e se abre a partir do mesmo ponto. */
function splashTheme(theme: Theme, from: Element): void {
  const styles = getComputedStyle(document.documentElement)
  const ink = splash(
    inkArea(from),
    {
      brand: [styles.getPropertyValue('--color-brand-start'), styles.getPropertyValue('--color-brand-end')],
      inner: INK_INNER[theme],
    },
    () => {
      if (current?.ink === ink) current.waiting = null
      // Sem as transições de cor dos componentes: por baixo da tinta, só atrasariam o tema novo.
      document.documentElement.classList.add('theme-ink')
      flushSync(() => apply(theme))
    },
    () => {
      if (current?.ink === ink) current = null
      // Tirar a classe recalcula a página inteira: fica para quando o aparelho estiver à toa.
      whenIdle(() => {
        if (!current) document.documentElement.classList.remove('theme-ink')
      })
    },
  )
  current = { ink, waiting: theme }
}

function stopSplash(): void {
  current?.ink.stop()
  current = null
  document.documentElement.classList.remove('theme-ink')
}

/**
 * O tema novo se espalha como tinta a partir do controle tocado, por cima do antigo (View Transitions). A página nova
 * ganha um nome próprio (`tema`): assim ela fica em um grupo só dela, e a antiga, inteira, embaixo.
 */
function spreadInk(theme: Theme, from: Element, wave = false): void {
  const root = document.documentElement
  const run = ++inkRun
  const area = inkArea(from)
  area.radius += INK_SLACK
  clearInk()
  root.style.removeProperty('view-transition-name')
  root.classList.add('theme-ink')
  root.classList.toggle('theme-wave', wave)
  const transition = document.startViewTransition(() => {
    // flushSync: o ícone e o nome do botão já precisam estar trocados na imagem do tema novo.
    flushSync(() => apply(theme))
    if (run === inkRun) root.style.setProperty('view-transition-name', 'tema')
  })
  // No Chrome e no Safari, a página não recebe toques enquanto a tinta corre: eles caem no `html`. Um toque no meio
  // termina a tinta na hora e vale para o que está embaixo dele (no Firefox, ele já chega lá sozinho).
  const passClick = (event: MouseEvent) => {
    if (event.target !== root) return
    transition.skipTransition()
    const target = document.elementFromPoint(event.clientX, event.clientY)
    if (!target || target === root) return
    if (target instanceof HTMLInputElement) target.focus()
    target.dispatchEvent(new MouseEvent('click', event))
  }
  root.addEventListener('click', passClick)
  transition.ready.then(
    () => {
      if (run !== inkRun) return
      ink = wave
        ? waveFrames().map(([frames, pseudoElement]) =>
            root.animate(frames, { duration: WAVE_MS, easing: WAVE_EASING, fill: 'both', pseudoElement }),
          )
        : inkFrames(area).map((frames, layer) =>
            root.animate(frames, { duration: INK_MS, fill: 'both', pseudoElement: `::view-transition-${INK_PARTS[layer]}(tema)` }),
          )
    },
    () => {
      // Outro toque no meio pula esta tinta: o tema é trocado do mesmo jeito, e não há erro a mostrar.
    },
  )
  void transition.finished.finally(() => {
    root.removeEventListener('click', passClick)
    if (run !== inkRun) return
    clearInk()
    root.classList.remove('theme-ink', 'theme-wave')
    root.style.removeProperty('view-transition-name')
  })
}

/**
 * Troca o tema. Com `from` (o controle tocado), com o mouse, o novo se espalha como tinta a partir dele (View
 * Transitions); no toque, a página antiga desce como uma onda. Sem `from`, ou sem View Transitions, as cores passam de um tema ao outro. Com
 * "reduzir movimento", troca direto.
 */
export function setTheme(theme: Theme, from?: Element | null): void {
  // A tinta já está indo para este tema: outro toque no mesmo botão não recomeça.
  if (current?.waiting === theme) return
  const undoing = current?.waiting != null
  if (theme === currentTheme() && !undoing) return
  if (current) stopSplash()
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch (error) {
    // Armazenamento bloqueado: o tema vale só até fechar a aba.
    if (import.meta.env.DEV) console.warn('Tema não guardado:', error)
  }
  // Desistiu antes de a tinta cobrir a tela: o tema ainda é o de antes.
  if (theme === currentTheme()) return
  const root = document.documentElement
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    apply(theme)
    return
  }
  if (from && matchMedia('(pointer: coarse)').matches) {
    // A onda (22/12/2026, a pedido: a tinta que revela travava no celular dele). Sem View Transitions (iOS antes do 18),
    // a tinta que cobre a tela e se abre; sem nenhuma das duas, direto, porque animar as cores de tudo pesa no celular.
    if (typeof document.startViewTransition === 'function') spreadInk(theme, from, true)
    else if (canSplash()) splashTheme(theme, from)
    else apply(theme)
    return
  }
  if (from && typeof document.startViewTransition === 'function') {
    spreadInk(theme, from)
    return
  }
  root.classList.add('theme-switching')
  apply(theme)
  window.clearTimeout(switching)
  switching = window.setTimeout(() => root.classList.remove('theme-switching'), SWITCH_MS)
}

function subscribe(onChange: () => void): () => void {
  // Outra aba trocou: esta acompanha, sem animar (a pessoa não está olhando para ela).
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key === THEME_KEY) apply(event.newValue === 'light' ? 'light' : 'dark')
  }
  window.addEventListener(CHANGE, onChange)
  window.addEventListener('storage', fromOtherTab)
  return () => {
    window.removeEventListener(CHANGE, onChange)
    window.removeEventListener('storage', fromOtherTab)
  }
}

export function useTheme(): [Theme, typeof setTheme] {
  const theme = useSyncExternalStore(subscribe, currentTheme, () => 'dark' as const)
  return [theme, setTheme]
}
