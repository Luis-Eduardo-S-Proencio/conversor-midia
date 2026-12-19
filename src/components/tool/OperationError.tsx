import { RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'

interface OperationErrorProps {
  /** O motivo, em linguagem simples. */
  children: ReactNode
  /** Repete a mesma operação, com os mesmos arquivos e opções. Sem ele, só a mensagem. */
  onRetry?: () => void
}

/** Uma operação que falhou: o motivo e o caminho de volta, igual em todas as ferramentas. O leitor de tela é avisado na hora. */
export function OperationError({ children, onRetry }: OperationErrorProps) {
  return (
    <Alert
      variant="error"
      title="Não foi possível concluir"
      className="animate-enter"
      action={
        onRetry && (
          <Button size="sm" icon={RotateCcw} onClick={onRetry}>
            Tentar novamente
          </Button>
        )
      }
    >
      {children}
    </Alert>
  )
}
