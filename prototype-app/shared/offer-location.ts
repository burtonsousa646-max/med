import type { components } from '../src/api.gen.ts'

export type OfferLocationPoint = components['schemas']['OfferLocationPoint']

export const normalizeOfferAddress = (address: string) => address.trim().toLowerCase().replace(/\s+/g, ' ')

function isOfferLocationPoint(value: unknown): value is OfferLocationPoint {
  if (!value || typeof value !== 'object') return false
  const { address, latitude, longitude } = value as Partial<OfferLocationPoint>
  return typeof address === 'string' && address.length <= 200 && !!normalizeOfferAddress(address)
    && typeof latitude === 'number' && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && typeof longitude === 'number' && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180
}

export function matchingOfferLocationPoints(addresses: string[] | undefined, points: unknown): OfferLocationPoint[] {
  if (!Array.isArray(points)) return []
  const current = new Map<string,string>()
  for (const address of addresses ?? []) {
    if (typeof address !== 'string') continue
    const key = normalizeOfferAddress(address)
    if (key && !current.has(key)) current.set(key,address.trim())
  }
  const matched: OfferLocationPoint[] = []
  for (const point of points) {
    if (!isOfferLocationPoint(point)) continue
    const key = normalizeOfferAddress(point.address)
    const address = current.get(key)
    if (!address) continue
    matched.push({ address, latitude:point.latitude, longitude:point.longitude })
    current.delete(key)
  }
  return matched
}

export function validOfferLocationPoints(addresses: string[] | undefined, points: unknown, online?: boolean) {
  return points === undefined || Array.isArray(points) && points.length <= 10
    && matchingOfferLocationPoints(online ? [] : addresses, points).length === points.length
}
