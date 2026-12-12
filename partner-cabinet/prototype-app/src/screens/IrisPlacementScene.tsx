import { BatteryFull, ChevronLeft, ChevronRight, LockKeyhole, Signal, Wifi } from 'lucide-react'
import portrait from '../assets/iris-portrait-hd.webp'
import smallPortrait from '../assets/iris-portrait-small.webp'
import IrisAppPlacement from './IrisAppPlacement'
import IrisBeautyPlacement from './IrisBeautyPlacement'
import IrisWebPlacement from './IrisWebPlacement'
import './iris-placement-scene.css'

function PhoneBar() {
  return <div className="iris-phone-bar">
    <span>9:41</span><i /><span><Signal /><Wifi /><BatteryFull /></span>
  </div>
}

export default function IrisPlacementScene({ channel, detail }: { channel: number; detail: boolean }) {
  return <div className="iris-scene" data-channel={channel} aria-hidden="true" inert>
    <img className="iris-scene__florist" src={portrait}
      srcSet={smallPortrait + ' 480w, ' + portrait + ' 1086w'}
      sizes="(max-width: 700px) 41vw, (max-width: 1720px) 29.5vw, 505px"
      width={1086} height={1448} alt="" decoding="async" loading="lazy" />
    {['app','web','beauty'].map((kind, index) => {
      const active = channel === index
      const slot = active ? 'front' : index === (channel + 1) % 3 ? 'left' : 'right'
      return <div key={kind} className="iris-device" data-kind={kind} data-slot={slot}>
        <div className="iris-device__glass">
          {kind === 'web' ? <>
            <div className="iris-browser-bar"><i /><ChevronLeft /><ChevronRight /><span><LockKeyhole />Витрина билайна</span></div>
            <IrisWebPlacement detail={active && detail} />
          </> : <>
            <PhoneBar />
            {kind === 'app' ? <IrisAppPlacement detail={active && detail} /> : <IrisBeautyPlacement detail={active && detail} />}
          </>}
          {kind !== 'web' && <span className="iris-device__home" />}
        </div>
        {kind === 'web' && <div className="iris-device__base">
          <div className="iris-device__deck"><i /><span /></div>
        </div>}
      </div>
    })}
  </div>
}
