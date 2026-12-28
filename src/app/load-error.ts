/** O código de uma tela não chegou: sem internet, ou a conexão parou no meio. */
export class LoadError extends Error {
  constructor() {
    super('O código da tela não chegou')
    this.name = 'LoadError'
  }
}
