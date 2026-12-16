import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { activeBeelineOffers } from '../../shared/beeline-benefits'
import { marketOfferPath } from '../../shared/market'
import { catalogFields, priceText } from '../../shared/market-catalog'
import { promoDay } from '../../shared/mvp-promo'
import poster from '../assets/hero-neighbours-1448.webp'
import posterSmall from '../assets/hero-neighbours-760.webp'
import motion from '../assets/hero-neighbours-motion.mp4'

const reducedMotionQuery = '(prefers-reduced-motion: reduce)'
const flowwowId = 'beef0000-0000-5000-8000-000000004263'

function FlowerOffer() {
  const offer = activeBeelineOffers(promoDay()).find(item => item.id === flowwowId)
  if (!offer) return null
  const { brand, benefit, condition } = catalogFields(offer)
  return (
    <figcaption className="cv6-hero-offer">
      <Link to={marketOfferPath(offer.id)} state={{fromLanding:true}} className="cv6-deal">
        <span className="cv6-deal-art" aria-hidden="true" style={{ backgroundImage: `url("${offer.image}")` }} />
        <span className="cv6-deal-brand">
          {offer.logo && <img src={offer.logo} alt="" width="34" height="34" />}
          {brand}
        </span>
        <strong className="cv6-deal-benefit">{benefit}</strong>
        <span className="cv6-deal-terms">{priceText(condition)}</span>
        <ArrowUpRight aria-hidden="true" className="cv6-deal-arrow" size={17} />
      </Link>
    </figcaption>
  )
}

export default function CarnicaHeroPoster() {
  const frame = useRef<HTMLElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia(reducedMotionQuery).matches)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    const preference = window.matchMedia(reducedMotionQuery)
    function sync() {
      setReducedMotion(preference.matches)
      if (preference.matches) setPlaying(false)
    }
    sync()
    preference.addEventListener('change', sync)
    return () => { preference.removeEventListener('change', sync); }
  }, [])

  useEffect(() => {
    const media = video.current
    if (!media || !frame.current) return

    let inView = false
    const sync = () => {
      if (!inView || document.hidden) {
        media.pause()
      } else if (media.paused && !media.error) {
        void media.play().catch(() => {
          if (video.current === media && media.paused) setPlaying(false)
        })
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= 0.25
      sync()
    }, { threshold: 0.25 })
    observer.observe(frame.current)
    document.addEventListener('visibilitychange', sync)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
      media.pause()
    }
  }, [reducedMotion])

  return (
    <figure className="cv6-poster-frame" ref={frame}>
      <img
        src={poster}
        srcSet={posterSmall + ' 760w, ' + poster + ' 1448w'}
        sizes="(max-width: 439px) 94vw, (max-width: 599px) clamp(49vw, 744px - 80vw, 94vw), (max-width: 1040px) 47vw, (min-width: 1680px) 903px, 54vw"
        width="1448"
        height="1086"
        alt="Бариста наливает кофе, флорист держит охапку маков, а барбер стрижёт клиента."
        fetchPriority="high"
      />
      {!reducedMotion && (
        <video
          className="cv6-poster-video"
          ref={video}
          src={motion}
          preload="none"
          muted
          playsInline
          loop
          aria-hidden="true"
          data-playing={playing}
          onPlaying={() => { setPlaying(true); }}
          onPause={() => { setPlaying(false); }}
          onWaiting={() => { setPlaying(false); }}
          onError={() => { setPlaying(false); }}
        />
      )}
      <FlowerOffer />
    </figure>
  )
}
