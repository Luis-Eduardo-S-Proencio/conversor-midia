import { reloadApp, useUpdateReady } from '../../app/app-update'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { Container } from './Container'

/**
 * Aviso de versão nova, no alto das telas raiz (Início e categorias). Nas ferramentas e nos editores ele não
 * aparece: recarregar ali perderia os arquivos abertos.
 */
export function UpdateNotice() {
  if (!useUpdateReady()) return null
  return (
    <Container className="pt-4">
      <Alert
        variant="info"
        title="Nova versão disponível"
        action={
          <Button variant="primary" onClick={reloadApp}>
            Atualizar
          </Button>
        }
      >
        Atualize para usar a versão mais recente do Moldaki.
      </Alert>
    </Container>
  )
}
