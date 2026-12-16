// Одна настройка для браузера и резервного пикселя на публичных страницах.
export function funnelCounterId(env: Record<string, unknown>) {
  const id = Number(env.VITE_METRIKA_ID || (env.MODE === 'production' ? 115140394 : 0))
  return env.MODE !== 'partner-demo' && Number.isSafeInteger(id) && id > 0 ? id : 0
}
