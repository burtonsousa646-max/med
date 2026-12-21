import { useQuery } from '@tanstack/react-query'
import { audienceGroups } from '../../shared/campaign-draft'
import type { SalesCampaignDetails } from '../../shared/sales'
import { CabinetDialog, CabinetFields, CampaignStatus } from './AccountCabinet'
import { MarketCardPreview } from './BenefitCard'
import { errorMessage, mvpRequest, useMvpSession } from './MvpSession'

const date = new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow'})

export function PaymentStatus({paid,publishedAt}:Pick<SalesCampaignDetails,'paid'|'publishedAt'>) {
  if (paid) return <span className="crm-status" data-status="published"><i/>Оплачено</span>
  return publishedAt ? <span className="crm-status" data-status="contract"><i/>Ждём оплату</span> : '—'
}

function optional(label:string,value?:string|false):[string,string][] {
  return value ? [[label,value]] : []
}

function Details({data}:{data:SalesCampaignDetails}) {
  const {card,submittedAt,publishedAt,signed,hasContract,reviewed,paid,audience,city,mode} = data
  const {offer} = card
  return <>
    <div>
      <div className="sales-campaign-title"><h2>{offer.title || 'Кампания'}</h2><CampaignStatus status={data.status}/></div>
      <p className="crm-muted">{card.name}</p>
    </div>
    <section>
      <h3>Этапы кампании</h3>
      <CabinetFields rows={[
        ['Заявка', date.format(submittedAt)],
        ['Договор', hasContract ? signed ? 'Подписан' : 'Ждём подпись' : signed ? 'Оферта принята' : 'Не оформлен'],
        ['Модерация', reviewed ? 'Пройдена' : 'Не завершена'],
        ['Первая публикация', publishedAt && date.format(publishedAt)],
        ['Оплата', <PaymentStatus paid={paid} publishedAt={publishedAt}/>],
      ]}/>
    </section>
    <section>
      <h3>Предложение</h3>
      <MarketCardPreview offer={card}/>
      <CabinetFields rows={[
        ['Промокод',offer.promo],
        ...optional('Скидка',offer.discount && offer.discount + ' %'),
        ...optional('Акция',offer.gift && '1 + 1'),
        ['Действует до',offer.until && offer.until.split('-').reverse().join('.')],
        ...optional('Условия акции',data.terms),
        ...optional('Где применить промокод',data.redeemAt),
        ...optional('Средний чек',data.check && data.check + ' ₽'),
        ...optional('Комиссия',data.fee && data.fee + ' %'),
        ...optional('Передача заказов',data.via),
        ['Формат',card.online ? 'Только онлайн' : 'Точки продаж'],
        ...optional('Адреса',card.addresses.join('\n')),
        ...optional('ERID',card.erid),
      ]}/>
    </section>
    <section>
      <h3>Клиент и менеджер</h3>
      <CabinetFields rows={[
        ['Клиент',card.name], ['ИНН',data.inn], ['Почта',data.email],
        ...optional('Сайт',card.website),
        ['Менеджер',data.manager || 'Не назначен'], ['Филиал',data.branch],
      ]}/>
    </section>
    <section>
      <h3>Аудитория</h3>
      <CabinetFields rows={[
        ...optional('Настройка',mode && (mode==='manual'?'Вручную':'Автоматически')),
        ['География',audienceGroups[0].choices[audience[0]]],
        ...optional('Город показа',audience[0]===1 && city),
        ...audienceGroups.slice(1).map(({title,choices},i):[string,string]=>[title[0].toUpperCase()+title.slice(1),choices[audience[i+1]]]),
        ...optional('Пожелания',data.wishes),
      ]}/>
    </section>
  </>
}

export function SalesCampaign({id,close}:{id:string;close:()=>void}) {
  const {email,role} = useMvpSession()
  const details = useQuery({
    queryKey:['sales',email,role,'campaign',id], retry:false, gcTime:0, refetchInterval:30_000,
    queryFn:({signal})=>mvpRequest<SalesCampaignDetails>('/sales/campaigns/'+encodeURIComponent(id),undefined,email,signal),
  })
  return <CabinetDialog title="Кампания" close={close}>
    <div className="sales-detail">
      {details.isPending ? <p role="status">Загружаем кампанию…</p> : details.error ?
        <div role="alert">{errorMessage(details.error)} <button type="button" className="bl-btn bl-btn--s" onClick={()=>void details.refetch()}>Повторить</button></div>
        : <Details data={details.data}/>}
    </div>
  </CabinetDialog>
}
