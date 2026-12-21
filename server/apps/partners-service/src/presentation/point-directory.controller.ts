import { Controller, Inject } from '@nestjs/common'
import { GrpcMethod } from '@nestjs/microservices'
import type {
  ListOrganizationSalesPointsRequest,
  ListOrganizationSalesPointsResponse,
  ListCampaignSalesPointsRequest,
  ListCampaignSalesPointsResponse,
  CreateSalesPointRequest,
  CreateSalesPointResponse,
  UpdateSalesPointRequest,
  UpdateSalesPointResponse,
} from '@platform/contracts/partners/v1/partners'
import { PointDirectory } from '../application'
import { rpcFailure } from './rpc-failure.ts'

/** Только основной порт Partners. Режим списка задаётся методом, а не параметром пользователя. */
@Controller()
export class PointDirectoryController {
  /** Принимает сценарии кабинета. */
  constructor(@Inject(PointDirectory) private readonly directory: PointDirectory) {}

  /** Справочник включает отключённые точки и ревизию для редактирования. */
  @GrpcMethod('PartnersService', 'ListOrganizationSalesPoints')
  listOrganizationSalesPoints(
    request: ListOrganizationSalesPointsRequest,
  ): Promise<ListOrganizationSalesPointsResponse> {
    return this.directory.list('org', request).catch(rpcFailure)
  }

  /** Редактор кампании получает только поля выбора активной точки. */
  @GrpcMethod('PartnersService', 'ListCampaignSalesPoints')
  async listCampaignSalesPoints(
    request: ListCampaignSalesPointsRequest,
  ): Promise<ListCampaignSalesPointsResponse> {
    const page = await this.directory.list('campaign', request).catch(rpcFailure)
    return {
      ...page,
      items: page.items.map(({ salesPointId, name, address }) => ({ salesPointId, name, address })),
    }
  }

  /** Создаёт активную точку с начальной ревизией. */
  @GrpcMethod('PartnersService', 'CreateSalesPoint')
  async createSalesPoint(request: CreateSalesPointRequest): Promise<CreateSalesPointResponse> {
    return { point: await this.directory.create(request).catch(rpcFailure) }
  }

  /** Заменяет полный набор редактируемых полей одной версии. */
  @GrpcMethod('PartnersService', 'UpdateSalesPoint')
  async updateSalesPoint(request: UpdateSalesPointRequest): Promise<UpdateSalesPointResponse> {
    return { point: await this.directory.update(request).catch(rpcFailure) }
  }
}
