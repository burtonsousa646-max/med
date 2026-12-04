import { lazy, useState } from 'react'
import type { RemoteLoader } from './RemoteBoundary.types'

export function useRemote(load: RemoteLoader) {
  const [attempt, setAttempt] = useState(0)
  const [Remote, setRemote] = useState(() => lazy(load))
  const retry = () => {
    setRemote(() => lazy(load))
    setAttempt((value) => value + 1)
  }
  return { Remote, attempt, retry }
}
