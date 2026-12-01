import { Search, X } from 'lucide-react'
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { setNavDirection } from '../../app/nav-direction'
import { categoryInfo, type ToolEntry } from '../../app/tool-catalog'
import { searchTools } from '../../app/tool-search'
import { IconButton } from '../ui/Button'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { ToolIcon } from '../ui/ToolIcon'

interface ToolSearchProps {
  className?: string
  /** "/" ou Ctrl+K leva o foco para cá. */
  shortcut?: boolean
}

const MAX_RESULTS = 8

/**
 * Pesquisa de ferramentas, pelo nome ou pelo que a pessoa quer fazer ("diminuir tamanho da foto"). Campo com
 * lista de sugestões (combobox): setas escolhem, Enter abre, Esc limpa.
 */
export function ToolSearch({ className, shortcut = false }: ToolSearchProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const deferred = useDeferredValue(query)
  const results = useMemo(() => searchTools(deferred, MAX_RESULTS), [deferred])
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const searching = deferred.trim().length > 0
  const current = Math.min(active, Math.max(0, results.length - 1))

  useEffect(() => {
    if (!shortcut) return
    function focusSearch(event: globalThis.KeyboardEvent) {
      const target = event.target
      const typing = target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      const slash = event.key === '/' && !typing
      const palette = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey)
      if ((!slash && !palette) || document.querySelector('dialog[open]')) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [shortcut])

  function open(tool: ToolEntry) {
    setNavDirection('forward')
    void navigate(tool.to, { viewTransition: true })
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (results.length === 0) return
      event.preventDefault()
      setActive((current + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
    } else if (event.key === 'Enter') {
      const tool = results[current]
      if (tool) open(tool)
    } else if (event.key === 'Escape' && query !== '') {
      event.preventDefault()
      setQuery('')
    }
  }

  return (
    <div role="search" className={cx('grid gap-2', className)}>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-4 grid place-items-center text-fg-subtle">
          <Icon icon={Search} />
        </span>
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label="Pesquisar ferramentas"
          aria-expanded={searching}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={searching && results[current] ? `${listId}-${results[current].id}` : undefined}
          aria-keyshortcuts={shortcut ? '/ Control+K Meta+K' : undefined}
          placeholder="O que você quer fazer?"
          autoComplete="off"
          enterKeyHint="go"
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value)
            setActive(0)
          }}
          onKeyDown={handleKeyDown}
          className="h-13 w-full rounded-lg border border-stroke bg-surface-1 pr-13 pl-12 text-base text-fg placeholder:text-fg-subtle"
        />
        {query !== '' && (
          <span className="absolute inset-y-0 right-1 grid place-items-center">
            <IconButton
              icon={X}
              label="Limpar pesquisa"
              tooltipAlign="end"
              onClick={() => {
                setQuery('')
                input.current?.focus()
              }}
            />
          </span>
        )}
      </div>
      <div id={listId} role="listbox" aria-label="Ferramentas encontradas" className={cx(!searching && 'hidden', 'overflow-hidden rounded-lg border border-border bg-surface-1')}>
        {results.map((tool, index) => (
          // O foco fica no campo (padrão combobox): o teclado escolhe pelas setas.
          // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
          <div
            key={tool.id}
            id={`${listId}-${tool.id}`}
            role="option"
            aria-selected={index === current}
            tabIndex={-1}
            onPointerEnter={() => setActive(index)}
            onClick={() => open(tool)}
            className={cx('flex min-h-14 cursor-pointer items-center gap-3.5 px-4 py-2', index === current && 'bg-surface-2')}
          >
            <ToolIcon icon={tool.icon} raised={index === current} />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="text-label text-fg">{tool.title}</span>
              <span className="truncate text-secondary text-fg-muted">{tool.description}</span>
            </span>
            <span className="shrink-0 text-caption text-fg-subtle max-sm:hidden">{categoryInfo(tool.media).title}</span>
          </div>
        ))}
        {searching && results.length === 0 && <p className="px-4 py-4 text-secondary text-fg-muted">Nenhuma ferramenta encontrada. Tente outras palavras, como “juntar PDF” ou “cortar vídeo”.</p>}
      </div>
      <p role="status" className="sr-only">
        {searching ? (results.length === 1 ? '1 ferramenta encontrada.' : `${results.length} ferramentas encontradas.`) : ''}
      </p>
    </div>
  )
}
