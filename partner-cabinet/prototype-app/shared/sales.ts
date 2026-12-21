import type { components } from '../src/api.gen.ts'

export type SalesMember = components['schemas']['SalesMember']
export type SalesSelection = Required<components['schemas']['StaffSalesFilters']>
export type SalesColumns = components['schemas']['StaffSalesColumns']
const salesSorts = ['branch','-branch','lead','-lead','manager','-manager'] as const
export type SalesSort = typeof salesSorts[number]
export function isSalesSort(value:unknown):value is SalesSort {
  return salesSorts.some(sort=>sort===value)
}
export type SalesRole = SalesMember['role']
export type SalesView = 'clients' | 'campaigns' | 'unpaid'
export type SalesReport = components['schemas']['SalesReport']
export type SalesRow = components['schemas']['SalesRow']
export type SalesCampaignDetails = components['schemas']['SalesCampaignDetails']
export type SalesBranchOverview = components['schemas']['SalesBranchOverview']
