/**
 * Os endereços do app, pelos rewrites do `vercel.json`. Cada `source` é escrito só com texto e um grupo de expressão
 * regular: assim ele vale igual na Vercel e aqui.
 */
export function rewritePatterns(vercelJson: string): RegExp[] {
  const { rewrites = [] } = JSON.parse(vercelJson) as { rewrites?: Array<{ source: string }> }
  return rewrites.map(({ source }) => new RegExp(`^${source}$`))
}
