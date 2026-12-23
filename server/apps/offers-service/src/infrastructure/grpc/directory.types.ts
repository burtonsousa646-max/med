import type { Client, CallOptions, ServiceError } from '@grpc/grpc-js'
import type {
  CheckSalesPointOrganizationRequest,
  CheckSalesPointOrganizationResponse,
  GetOfferOrganizationRequest,
  GetOfferOrganizationResponse,
} from '@platform/contracts/partners/v1/partners'

/** Унарный вызов с обязательным ограничением времени на уровне транспорта. */
export type Unary<I, O> = (
  request: I,
  options: CallOptions,
  callback: (error: ServiceError | null, result?: O) => void,
) => void

/** Только два метода служебного порта, разрешённые сертификату Offers. */
export interface DirectoryClient extends Client {
  getOfferOrganization: Unary<GetOfferOrganizationRequest, GetOfferOrganizationResponse>
  checkSalesPointOrganization: Unary<
    CheckSalesPointOrganizationRequest,
    CheckSalesPointOrganizationResponse
  >
}
