import { useCallback, useEffect, useRef, useState } from 'react'

export type MarketPosition = {latitude: number; longitude: number}
export type LocationStatus = 'idle' | 'pending' | 'ready' | 'denied' | 'unavailable' | 'error'

export function useMarketLocation(onPosition: (position: MarketPosition | null) => void) {
  const [status, setStatus] = useState<LocationStatus>('idle')
  const request = useRef<symbol | null>(null)
  const receive = useRef(onPosition)
  receive.current = onPosition
  useEffect(() => () => { request.current = null }, [])

  const clear = useCallback(() => {
    request.current = null
    setStatus('idle')
    receive.current(null)
  }, [])

  const locate = useCallback(() => {
    if (request.current) return
    const capabilities: { geolocation?: Geolocation } = navigator
    const { geolocation } = capabilities
    if (!geolocation) {
      receive.current(null)
      setStatus('unavailable')
      return
    }
    const token = Symbol()
    request.current = token
    setStatus('pending')
    geolocation.getCurrentPosition(({coords}) => {
      if (request.current !== token) return
      request.current = null
      setStatus('ready')
      receive.current({latitude: coords.latitude, longitude: coords.longitude})
    }, error => {
      if (request.current !== token) return
      request.current = null
      setStatus(error.code === 1 ? 'denied' : 'error')
      receive.current(null)
    }, {timeout: 10_000, maximumAge: 0})
  }, [])

  return {status, locate, clear}
}
