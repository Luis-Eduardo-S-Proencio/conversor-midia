import { useId, type ReactNode } from 'react'
import { Button } from './Button'
import { useModalDialog } from './useModalDialog'

interface ConfirmDialogProps {
  open: boolean
  title: string
  description?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  /** Ação que perde algo (ex.: "Descartar"): botão de perigo. */
  destructive?: boolean
  onConfirm: () => void
  /** Cancelar: botão, Esc, toque no fundo, voltar do Android. */
  onCancel: () => void
  /** Fechar sem responder (Esc, fundo, voltar), quando isso não é o mesmo que a segunda opção. O foco começa na primeira. */
  onDismiss?: () => void
  /**
   * Empilhar um passo no histórico, para o voltar fechar o diálogo (padrão). Desligue quando o diálogo
   * nasce de uma navegação bloqueada: aí o voltar já é a navegação em questão.
   */
  historyStep?: boolean
}

/**
 * Pergunta de confirmação (ex.: "Descartar edição?"). O foco começa em cancelar, a opção segura,
 * e volta a quem abriu ao fechar.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancelar',
  destructive = false,
  onConfirm,
  onCancel,
  onDismiss,
  historyStep = true,
}: ConfirmDialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const { ref: dialogRef, onCancel: handleCancel, onClick: handleBackdropClick } = useModalDialog(open, onDismiss ?? onCancel, { historyStep })

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      onClick={handleBackdropClick}
      className="modal-dialog"
    >
      <div className="modal-panel grid gap-5 rounded-xl border border-border-strong bg-surface-2 p-5 text-fg shadow-2">
        <div className="grid gap-1.5">
          <h2 id={titleId} className="text-section">
            {title}
          </h2>
          {description && (
            <p id={descriptionId} className="text-secondary text-fg-muted">
              {description}
            </p>
          )}
        </div>
        {/* No celular, um embaixo do outro, com o principal em cima ("Baixar e transcrever" não cabia na metade). */}
        <div className="grid gap-2 sm:grid-cols-2">
          <Button autoFocus={!onDismiss} onClick={onCancel} className="max-sm:order-last">
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? 'secondary' : 'primary'}
            data-autofocus={onDismiss ? '' : undefined}
            onClick={onConfirm}
            className={destructive ? 'text-danger not-disabled:hover:bg-danger-subtle' : undefined}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  )
}
