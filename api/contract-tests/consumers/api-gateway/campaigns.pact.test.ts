import { verifyEmptyResponse } from './empty-response.ts'
import { fileURLToPath } from 'node:url'
import { PactV4 } from '@pact-foundation/pact'
import { expect, it } from 'vitest'
import { CampaignDecision, LauncherGrpcClient } from '@server/apps/api-gateway/src/campaigns'
import { RequestScope } from '@server/apps/api-gateway/src/grpc'

const dir = fileURLToPath(new URL('../../../pacts/grpc', import.meta.url))
const proto = fileURLToPath(
  new URL('../../../proto/campaign-launcher/v1/campaign_launcher.proto', import.meta.url),
)
const userId = '018f4ca0-f068-7762-8a00-000000004001'
const draftId = '018f4ca0-f068-7762-8a00-000000004005'
const organizationId = '018f4ca0-f068-7762-8a00-000000004007'
const inn = '012345678901'
const key = '018f4ca0-f068-7762-8a00-000000004006'
const actor = { userId, companyId: '' }
const owner = { authenticated: actor }
const target = { owner, draftId }
const proposal = { title: 'Скидка', regionIds: [] }
const session = { user_id: userId }
const principal = { authenticated: session }
const item = { owner: principal, draft_id: draftId }
const draft = {
  id: draftId,
  author_id: userId,
  status: 'DRAFT_STATUS_DRAFT',
  revision: 1,
  proposal: { title: 'Скидка' },
}
const change = { target: item, revision: 1, idempotency_key: key }

it('004/T5, T10, T13 — Gateway передаёт личность, ревизию и ключ команды Launcher', async () => {
  const pact = new PactV4({ consumer: 'api-gateway', provider: 'campaign-launcher-service', dir })
  const operations = [
    {
      method: 'CreateDraft',
      state: 'первое изменение предложения',
      request: { owner: principal, idempotency_key: key, proposal: { title: 'Скидка' } },
      response: {
        draft: {
          ...draft,
          id:
            "matching(regex, '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$', '" +
            draftId +
            "')",
        },
      },
      call: (client: LauncherGrpcClient, scope: RequestScope) =>
        client.createDraft(
          { owner, proposal, idempotencyKey: key, business: undefined, profile: undefined },
          scope,
        ),
    },
    {
      method: 'GetDraft',
      request: { target: item },
      response: { draft },
      call: (client: LauncherGrpcClient, scope: RequestScope) => client.getDraft({ target }, scope),
    },
    {
      method: 'ListCampaigns',
      request: { actor: session, limit: 20 },
      response: { items: [draft] },
      call: (client: LauncherGrpcClient, scope: RequestScope) =>
        client.listCampaigns({ actor, limit: 20 }, scope),
    },
    {
      method: 'SaveDraft',
      request: { ...change, business: { city: 'Москва' }, proposal: { title: 'Скидка' } },
      response: { draft: { ...draft, revision: 2, business: { city: 'Москва' } } },
      call: (client: LauncherGrpcClient, scope: RequestScope) =>
        client.saveDraft(
          {
            target,
            revision: 1,
            idempotencyKey: key,
            business: { inn: '', phone: '', city: 'Москва', locations: [] },
            proposal,
          },
          scope,
        ),
    },
    {
      method: 'BindOrganization',
      state: 'автор личного черновика вступил в организацию',
      request: { ...change, inn },
      response: {
        draft: {
          ...draft,
          revision: 2,
          organization_id: organizationId,
          business: { inn },
          locked_fields: ['PROFILE_FIELD_INN'],
        },
      },
      call: (client: LauncherGrpcClient, scope: RequestScope) =>
        client.bindOrganization({ target, revision: 1, idempotencyKey: key, inn }, scope),
    },
    {
      method: 'DecideCampaign',
      state: 'отправка комплекта',
      request: { ...change, revision: 1, decision: 'CAMPAIGN_DECISION_SUBMIT' },
      response: { draft: { ...draft, revision: 2, status: 'DRAFT_STATUS_PENDING' } },
      call: (client: LauncherGrpcClient, scope: RequestScope) =>
        client.decideCampaign(
          {
            target,
            idempotencyKey: key,
            revision: 1,
            decision: CampaignDecision.CAMPAIGN_DECISION_SUBMIT,
          },
          scope,
        ),
    },
    {
      method: 'DecideCampaign',
      state: 'согласование менеджером',
      request: { ...change, revision: 2, decision: 'CAMPAIGN_DECISION_APPROVE' },
      response: { draft: { ...draft, revision: 3, status: 'DRAFT_STATUS_APPROVED' } },
      call: (client: LauncherGrpcClient, scope: RequestScope) =>
        client.decideCampaign(
          {
            target,
            idempotencyKey: key,
            revision: 2,
            decision: CampaignDecision.CAMPAIGN_DECISION_APPROVE,
          },
          scope,
        ),
    },
    {
      method: 'DecideCampaign',
      state: 'возврат на доработку',
      request: {
        ...change,
        revision: 2,
        decision: 'CAMPAIGN_DECISION_REJECT',
        reason: 'Измените условия',
      },
      response: { draft: { ...draft, revision: 3, status: 'DRAFT_STATUS_CHANGES_REQUIRED' } },
      call: (client: LauncherGrpcClient, scope: RequestScope) =>
        client.decideCampaign(
          {
            target,
            idempotencyKey: key,
            revision: 2,
            decision: CampaignDecision.CAMPAIGN_DECISION_REJECT,
            reason: 'Измените условия',
          },
          scope,
        ),
    },
    {
      method: 'DecideCampaign',
      state: 'у менеджера отозвано право решения',
      request: { ...change, revision: 2, decision: 'CAMPAIGN_DECISION_APPROVE' },
      responseMetadata: { 'grpc-status': '7' },
      call: (client: LauncherGrpcClient, scope: RequestScope) =>
        client.decideCampaign(
          {
            target,
            idempotencyKey: key,
            revision: 2,
            decision: CampaignDecision.CAMPAIGN_DECISION_APPROVE,
          },
          scope,
        ),
    },
    {
      method: 'DeleteDraft',
      request: change,
      response: {},
      call: (client: LauncherGrpcClient, scope: RequestScope) =>
        client.deleteDraft({ target, revision: 1, idempotencyKey: key }, scope),
    },
  ]
  for (const operation of operations) {
    const transport = pact
      .addSynchronousInteraction(
        'Кабинет вызывает ' +
          operation.method +
          (operation.method === 'DecideCampaign' ? ' ' + String(operation.state) : ''),
      )
      .given(operation.state ?? 'доступен личный черновик')
      .usingPlugin({ plugin: 'protobuf', version: '0.8.1' })
      .withPluginContents(
        JSON.stringify({
          'pact:proto': proto,
          'pact:proto-service': 'CampaignLauncherService/' + operation.method,
          'pact:content-type': 'application/protobuf',
          request: operation.request,
          response: operation.response,
          responseMetadata: operation.responseMetadata,
        }),
        'application/grpc',
      )
      .startTransport('grpc', '127.0.0.1')
    const execute = async (port: number) => {
      const client = new LauncherGrpcClient('127.0.0.1:' + String(port), 3000)
      try {
        const result = operation.call(client, new RequestScope(5000))
        if (operation.responseMetadata) await expect(result).rejects.toMatchObject({ code: 7 })
        else expect(await result).toBeDefined()
      } finally {
        client.onModuleDestroy()
      }
    }
    if (operation.method === 'DeleteDraft' || operation.responseMetadata)
      await verifyEmptyResponse(transport, dir, execute)
    else await transport.executeTest(({ port }) => execute(port))
  }
})
