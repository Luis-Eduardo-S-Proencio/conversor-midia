/* Tipos mínimos das bibliotecas em WebAssembly que não trazem os seus. */

/** O ONNX Runtime com placa de vídeo (`onnxruntime-web/webgpu`), com outro nome: ver o `alias` em `vite.config.ts`. */
declare module 'onnxruntime-web-gpu' {
  export * from 'onnxruntime-web/wasm'
}

declare module 'libheif-js/libheif-wasm/libheif.js' {
  const create: (options: { wasmBinary: ArrayBuffer }) => Promise<unknown>
  export default create
}

declare module 'tesseract.js-core/tesseract-core-simd-lstm.js' {
  const create: (options: object) => Promise<unknown>
  export default create
}

declare module 'tesseract.js-core/tesseract-core-lstm.js' {
  const create: (options: object) => Promise<unknown>
  export default create
}
