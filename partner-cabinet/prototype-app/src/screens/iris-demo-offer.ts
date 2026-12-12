import { emptyOffer } from '../../shared/campaign-offer'
import type { MarketOffer } from '../../shared/market'
import bouquet from '../assets/iris-bouquet-hd.webp'
import irisLogo from '../assets/iris-mark.svg'

export { irisLogo }
export const irisOffer: MarketOffer = {
  id: '70690ef6-c211-40d1-84b8-9541244c210c',
  name: 'Цветочная мастерская «Ирис»',
  catalog: { brand: 'Ирис', benefit: 'Ваза в подарок', condition: 'К букету пионов' },
  offer: { ...emptyOffer, title: 'Ваза в подарок к букету пионов', promo: 'PION', gift: true, layout: 'photo' },
  category: 'Цветы и подарки', group: 'shopping', online: true,
  addresses: [], website: '', erid: '', image: bouquet, logo: irisLogo,
}
