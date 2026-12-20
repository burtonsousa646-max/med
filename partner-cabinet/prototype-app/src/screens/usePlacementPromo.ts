import { useEffect, useState } from 'react'
import { promotionEndsAt } from '../../shared/partner-campaign-draft'

export function usePlacementPromo() {
  const [promoActive, setPromoActive] = useState(() => Date.now() < promotionEndsAt)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const sync = () => {
      clearTimeout(timer)
      const remaining = promotionEndsAt - Date.now()
      setPromoActive(remaining > 0)
      if (remaining > 0) timer = setTimeout(sync, Math.min(remaining, 2_147_483_647))
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])

  return promoActive
}
