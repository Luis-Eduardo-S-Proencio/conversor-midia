import { CornerDownLeft, Search, SearchX, X } from 'lucide-react'
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { setNavDirection } from '../../app/nav-direction'
import { groupHits, searchTools, type SearchGroup, type SearchHit } from '../../app/tool-search'
import { IconButton } from '../ui/Button'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { ToolIcon } from '../ui/ToolIcon'
import { controlLabel, isSearchShortcut } from './shortcut-label'

interface ToolSearchProps {
  className?: string
  /** "/" ou Ctrl+Espaço leva o foco para cá (a pesquisa do Início). */
  shortcut?: boolean
  /**
   * `inline`: campo na página, com a lista logo abaixo quando há texto. `palette`: dentro do painel de
   * pesquisa (Ctrl+Espaço), com o campo sem moldura, a lista sempre à vista e as sugestões antes de digitar.
   */
  variant?: 'inline' | 'palette'
  /** Antes de digitar (no painel): atalhos, como as recentes e as categorias. */
  suggestions?: readonly SearchGroup[]
  /**
   * A ferramenta escolhida toma o lugar da entrada atual no histórico: no painel, a entrada é o passo dele, e
   * trocá-la é o que o fecha (o voltar leva à tela de onde ele foi aberto).
   */
  replace?: boolean
  /** Um botão de 176 px na ponta direita do campo, na mesma linha (o "Abrir arquivo" do Início do computador); em janela estreita, embaixo dele. */
  action?: ReactNode
}

const MAX_RESULTS = { inline: 8, palette: 12 } as const

/**
 * Pesquisa de ferramentas, pelo nome ou pelo que a pessoa quer fazer ("diminuir tamanho da foto"). Campo com
 * lista de sugestões (combobox) agrupadas pela categoria: setas escolhem, Enter abre, Esc limpa.
 */
export function ToolSearch({ className, shortcut = false, variant = 'inline', suggestions = [], replace = false, action }: ToolSearchProps) {
  const [query, setQuery] = useState('')
  /** A opção escolhida pelas setas ou pelo ponteiro; antes disso, nenhuma, e Enter abre a primeira. */
  const [active, setActive] = useState<number | null>(null)
  const deferred = useDeferredValue(query)
  const palette = variant === 'palette'
  const hasAction = Boolean(action)
  const searching = deferred.trim().length > 0
  const groups = useMemo(() => (searching ? groupHits(searchTools(deferred, MAX_RESULTS[variant])) : palette ? suggestions : []), [deferred, searching, palette, suggestions, variant])
  // A ordem do teclado é a da tela: um grupo depois do outro.
  const results = useMemo(() => groups.flatMap((group) => group.hits), [groups])
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const current = active === null ? null : Math.min(active, Math.max(0, results.length - 1))
  const listShown = searching || (palette && results.length > 0)
  const optionId = (hit: SearchHit, group: SearchGroup) => `${listId}-${group.id}-${hit.id}`
  const currentHit = current === null ? undefined : results[current]
  const currentGroup = groups.find((group) => currentHit && group.hits.includes(currentHit))
  const activeId = listShown && currentHit && currentGroup ? optionId(currentHit, currentGroup) : undefined

  useEffect(() => {
    if (!shortcut) return
    function focusSearch(event: globalThis.KeyboardEvent) {
      const target = event.target
      const typing = target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      const slash = event.key === '/' && !typing
      if ((!slash && !isSearchShortcut(event)) || document.querySelector('dialog[open]')) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [shortcut])

  // A escolhida pelo teclado fica sempre à vista na lista que rola (no painel).
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  function open(hit: SearchHit) {
    setNavDirection('forward')
    void navigate(hit.to, { viewTransition: true, replace })
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (results.length === 0) return
      event.preventDefault()
      const down = event.key === 'ArrowDown'
      // Sem nenhuma escolhida, ↓ vai à primeira e ↑ à última.
      setActive(current === null ? (down ? 0 : results.length - 1) : (current + (down ? 1 : -1) + results.length) % results.length)
    } else if (event.key === 'Enter') {
      const hit = currentHit ?? results[0]
      if (hit && listShown) open(hit)
    } else if (event.key === 'Escape' && query !== '') {
      event.preventDefault()
      // No painel, Esc com texto só limpa; o seguinte fecha o painel.
      event.stopPropagation()
      setQuery('')
      setActive(null)
    }
  }

  return (
    <div role="search" className={cx(!palette && 'grid', palette ? 'flex min-h-0 flex-1 flex-col' : 'gap-2', className)}>
      <div className={cx('relative', palette && 'shrink-0 border-b border-border', hasAction && 'max-sm:grid max-sm:gap-3')}>
        {/* Com o botão embaixo (janela estreita), a lupa e a tecla se guiam só pelo campo. */}
        <div className={hasAction ? 'relative sm:contents' : 'contents'}>
          <span className={cx('pointer-events-none absolute inset-y-0 grid place-items-center text-fg-subtle', palette ? 'left-5' : 'left-4')}>
            <Icon icon={Search} />
          </span>
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-label="Pesquisar ferramentas"
            aria-expanded={listShown}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            aria-keyshortcuts={shortcut ? '/ Control+Space' : undefined}
            placeholder={palette ? 'Pesquisar ferramentas' : 'O que você quer fazer?'}
            autoComplete="off"
            enterKeyHint="go"
            data-autofocus={palette || undefined}
            // A casca do app não abre o painel de pesquisa quando a página tem a própria (o atalho vem para cá).
            data-search-shortcut={shortcut || undefined}
            value={query}
            onChange={(event) => {
              setQuery(event.currentTarget.value)
              setActive(null)
            }}
            onKeyDown={handleKeyDown}
            className={cx(
              'w-full text-base text-fg placeholder:text-fg-subtle',
              palette
                ? 'h-15 bg-transparent pr-14 pl-14 focus-visible:outline-none'
                : cx('search-field rounded-xl border border-stroke bg-surface-1 pr-14 pl-12 shadow-1', hasAction ? 'h-14 sm:h-16 sm:pr-60 md:pr-76' : 'h-14 md:pr-32'),
            )}
          />
          <span className={cx('absolute inset-y-0 right-2 flex items-center gap-1', hasAction && 'sm:right-47')}>
            {query !== '' ? (
              <IconButton
                icon={X}
                label="Limpar pesquisa"
                tooltipAlign="end"
                onClick={() => {
                  setQuery('')
                  setActive(null)
                  input.current?.focus()
                }}
              />
            ) : (
              shortcut && (
                <span aria-hidden="true" className="kbd mr-2 hidden pointer-fine:md:inline-flex">
                  {controlLabel()} Espaço
                </span>
              )
            )}
          </span>
        </div>
        {hasAction && <div className="sm:absolute sm:inset-y-0 sm:right-1.75 sm:grid sm:w-44 sm:place-items-center">{action}</div>}
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label={searching ? 'Ferramentas encontradas' : 'Sugestões'}
        className={cx(
          !listShown && !palette && 'hidden',
          palette ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain p-2' : 'animate-enter overflow-hidden rounded-xl border border-border-strong bg-surface-1 p-1.5 shadow-2',
        )}
      >
        {listShown &&
          groups.map((group) => {
            const titleId = `${listId}-${group.id}`
            return (
              <div key={group.id} role="group" aria-labelledby={titleId} className="grid">
                <div id={titleId} role="presentation" className="px-3 pt-2.5 pb-1.5 text-caption text-fg-subtle">
                  {group.title}
                </div>
                {group.hits.map((hit) => {
                  const selected = hit === currentHit
                  return (
                    // O foco fica no campo (padrão combobox): o teclado escolhe pelas setas.
                    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
                    <div
                      key={hit.id}
                      id={optionId(hit, group)}
                      role="option"
                      aria-selected={selected}
                      tabIndex={-1}
                      data-tone={hit.category}
                      onPointerMove={() => {
                        if (!selected) setActive(results.indexOf(hit))
                      }}
                      onClick={() => open(hit)}
                      className={cx('group flex min-h-14 cursor-pointer items-center gap-3 rounded-md px-3 py-2', selected && 'bg-surface-2')}
                    >
                      <ToolIcon icon={hit.icon} tone={hit.category} appOnPhone />
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <span className="truncate text-label text-fg">{hit.title}</span>
                        <span className="truncate text-secondary text-fg-muted">{hit.description}</span>
                        {/* Onde fica a função: no celular, embaixo, para o nome ter a linha toda; mais largo, à direita. */}
                        {hit.feature && <span className="truncate text-caption text-fg-subtle sm:hidden">{`em ${hit.place}`}</span>}
                      </span>
                      {hit.feature && <span className="shrink-0 text-caption text-fg-subtle max-sm:hidden">{`em ${hit.place}`}</span>}
                      <Icon icon={CornerDownLeft} size="sm" className={cx('shrink-0 text-fg-subtle max-sm:hidden', !selected && 'invisible')} />
                    </div>
                  )
                })}
              </div>
            )
          })}
        {searching && results.length === 0 && (
          // O que foi digitado aparece de volta: a pessoa vê se errou uma letra antes de tentar outra palavra.
          <div className="flex items-start gap-3 px-3 py-4">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface-3 text-fg-subtle">
              <Icon icon={SearchX} />
            </span>
            <p className="grid min-w-0 gap-0.5 text-secondary text-fg-muted">
              <span className="text-label break-words text-fg">{`Nada encontrado para “${deferred.trim()}”`}</span>
              <span>Tente outras palavras, como “juntar PDF” ou “cortar vídeo”.</span>
            </p>
          </div>
        )}
      </div>
      <p role="status" className="sr-only">
        {searching ? (results.length === 1 ? '1 ferramenta encontrada.' : `${results.length} ferramentas encontradas.`) : ''}
      </p>
    </div>
  )
}
