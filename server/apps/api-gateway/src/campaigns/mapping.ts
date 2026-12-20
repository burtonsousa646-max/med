import {
  DraftStatus,
  ProfileField,
  type Draft,
  type BusinessData,
  type Proposal,
} from '@platform/contracts/campaign-launcher/v1/campaign_launcher'
import type { components } from '../generated/platform.ts'
import { GatewayError } from '../errors.ts'

/** Отсутствующий шаг остаётся отсутствующим при первом сохранении предложения. */
export function business(
  input?: components['schemas']['CampaignBusinessInput'],
): BusinessData | undefined {
  if (!input) return undefined
  return {
    ...input,
    inn: input.inn ?? '',
    phone: input.phone ?? '',
    locations: (input.locations ?? []).map((point) => ({
      ...point,
      name: point.name ?? '',
      address: point.address ?? '',
    })),
  }
}

/** Приводит список регионов к представлению protobuf. */
export function proposal(input?: components['schemas']['CampaignProposal']): Proposal | undefined {
  return input && { ...input, regionIds: input.regionIds ?? [] }
}

/** Публикует только перечисленные поля, исключая внутренние метки и будущие расширения RPC. */
function fields<T extends object>(source: T, keys: readonly (keyof T)[]) {
  return Object.fromEntries(
    keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]),
  )
}

/** Ограничивает ответ публичными полями контракта, преобразует перечисления Launcher. */
export function snapshot(draft?: Draft): components['schemas']['CampaignDraft'] {
  if (
    !draft?.id ||
    !draft.authorId ||
    !draft.revision ||
    !Object.values(DraftStatus).includes(draft.status) ||
    draft.status === DraftStatus.UNRECOGNIZED ||
    draft.status === DraftStatus.DRAFT_STATUS_UNSPECIFIED
  )
    throw new GatewayError(503)
  const status = draft.status
    .slice('DRAFT_STATUS_'.length)
    .toLowerCase() as components['schemas']['CampaignDraft']['status']
  const lockedFields = draft.lockedFields.map((field) => {
    switch (field) {
      case ProfileField.PROFILE_FIELD_INN:
        return 'inn' as const
      case ProfileField.PROFILE_FIELD_PHONE:
        return 'phone' as const
      case ProfileField.PROFILE_FIELD_EMAIL:
        return 'email' as const
      case ProfileField.PROFILE_FIELD_CUSTOMER_NAME:
        return 'customer_name' as const
      default:
        throw new GatewayError(503)
    }
  })
  return {
    id: draft.id,
    revision: draft.revision,
    authorId: draft.authorId,
    status,
    lockedFields,
    ...(draft.organizationId && { organizationId: draft.organizationId }),
    ...(draft.offerId && { offerId: draft.offerId }),
    ...(draft.rejectionReason && { rejectionReason: draft.rejectionReason }),
    ...(draft.contractVersionId && { contractVersionId: draft.contractVersionId }),
    ...(draft.signedCopyId && { signedCopyId: draft.signedCopyId }),
    ...(draft.business && {
      business: {
        ...fields(draft.business, [
          'inn',
          'phone',
          'email',
          'customerName',
          'businessName',
          'industry',
          'city',
          'website',
          'kpp',
          'ogrn',
          'okved',
          'registryAddress',
          'offerAccepted',
        ]),
        locations: draft.business.locations.map((point) =>
          fields(point, ['name', 'address', 'salesPointId']),
        ),
      },
    }),
    ...(draft.proposal && {
      proposal: fields(draft.proposal, [
        'title',
        'terms',
        'promoCode',
        'discountPercent',
        'activationUrl',
        'channel',
        'startsOn',
        'endsOn',
        'regionIds',
      ]),
    }),
  }
}
