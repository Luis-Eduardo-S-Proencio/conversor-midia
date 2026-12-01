import type { FramePlan, PhotoContent, PhotoEdit, SharedEdit } from '../../../core/image/photo-edit'

/** O que cada grupo do editor recebe. `group`: mudanças seguidas com o mesmo nome são um passo só de desfazer. */
export interface PanelContext {
  /** A receita da foto à mostra. */
  edit: PhotoEdit
  /** O arquivo que vai sair. */
  plan: FramePlan
  changeShared: (changes: Partial<SharedEdit>, group?: string) => void
  changeContent: (changes: Partial<PhotoContent>, group?: string) => void
}
