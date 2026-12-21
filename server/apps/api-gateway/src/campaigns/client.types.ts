import type { CallOptions, Client, ClientUnaryCall, Metadata, ServiceError } from '@grpc/grpc-js'
import type {
  DecideCampaignRequest,
  DecideCampaignResponse,
  BindOrganizationRequest,
  BindOrganizationResponse,
  CreateDraftRequest,
  CreateDraftResponse,
  GetDraftRequest,
  GetDraftResponse,
  ListCampaignsRequest,
  ListCampaignsResponse,
  SaveDraftRequest,
  SaveDraftResponse,
  DeleteDraftRequest,
  DeleteDraftResponse,
} from '@platform/contracts/campaign-launcher/v1/campaign_launcher'
type Unary<I, O> = (
  request: I,
  metadata: Metadata,
  options: CallOptions,
  callback: (error: ServiceError | null, result?: O) => void,
) => ClientUnaryCall

/** Типизированные unary-методы внутреннего контракта Launcher. */
export interface NativeLauncher extends Client {
  decideCampaign: Unary<DecideCampaignRequest, DecideCampaignResponse>
  bindOrganization: Unary<BindOrganizationRequest, BindOrganizationResponse>
  createDraft: Unary<CreateDraftRequest, CreateDraftResponse>
  getDraft: Unary<GetDraftRequest, GetDraftResponse>
  listCampaigns: Unary<ListCampaignsRequest, ListCampaignsResponse>
  saveDraft: Unary<SaveDraftRequest, SaveDraftResponse>
  deleteDraft: Unary<DeleteDraftRequest, DeleteDraftResponse>
}
