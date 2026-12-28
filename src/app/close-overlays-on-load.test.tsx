import { describe, expect, it } from 'vitest'
import { withoutOverlays } from './close-overlays-on-load'

// Página recarregada com um painel aberto: o passo dele continua no histórico, sem o painel.

describe('recarregar com um painel aberto', () => {
  it('tira a marca do painel e guarda quantos passos o voltar pula', () => {
    expect(withoutOverlays({ usr: { overlays: ['grupo', 'aviso'], origem: 'inicio' }, key: 'a', idx: 5 })).toEqual({ usr: { origem: 'inicio', closedSteps: 2 }, key: 'a', idx: 5 })
  })

  it('soma os de uma recarga anterior', () => {
    expect(withoutOverlays({ usr: { overlays: ['grupo'], closedSteps: 1 }, key: 'a', idx: 5 })).toEqual({ usr: { closedSteps: 2 }, key: 'a', idx: 5 })
  })

  it('sem tela do site antes dele, o voltar vai para o pai da tela', () => {
    expect(withoutOverlays({ usr: { overlays: ['grupo'] }, key: 'a', idx: 1 })).toEqual({ usr: { closedSteps: 1, direct: true }, key: 'a', idx: 1 })
  })

  it('sem painel aberto, nada muda', () => {
    expect(withoutOverlays({ usr: null, key: 'a', idx: 1 })).toEqual({ usr: null, key: 'a', idx: 1 })
  })
})
