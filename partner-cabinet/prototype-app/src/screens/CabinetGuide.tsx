import { Link } from 'react-router'
import { ArrowUpRight, ChartColumn, ClipboardList, FileSearch, Megaphone, Store } from 'lucide-react'

export function CabinetGuide({ staff, close }: { staff: boolean; close: () => void }) {
  const tasks = staff ? [
    { title: 'Проверить кампанию', description: 'Сверьте условия, материалы и erid. После поступления оплаты подтвердите её в карточке.', to: '/app/staff?view=tasks&task=review', Icon: FileSearch },
    { title: 'Проверить договор', description: 'Откройте загруженный экземпляр и проверьте подпись партнёра.', to: '/app/staff?view=tasks&task=contract', Icon: ClipboardList },
    { title: 'Посмотреть все предложения', description: 'Найдите предложение и проверьте, что увидит клиент на витрине.', to: '/app/staff?catalog=1', Icon: Store },
  ] : [
    { title: 'Подготовить предложение', description: 'Заполните предложение с сайта или вручную, укажите реквизиты и отправьте кампанию. Черновик сохранится в разделе «Мои кампании».', to: '/app/campaigns/new', Icon: Megaphone },
    { title: 'Проверить статус кампании', description: 'После первой отправки скачайте договор в карточке кампании, подпишите и загрузите его туда же. Когда сотрудник подтвердит подпись, начнётся модерация.', to: '/app/campaigns', Icon: ClipboardList },
    { title: 'Посмотреть отклик', description: 'После публикации в статистике появятся показы и действия клиентов.', to: '/app/statistics', Icon: ChartColumn },
  ]
  return <ul className="crm-guide">{tasks.map(({ title, description, to, Icon }) =>
    <li key={to}><Link to={to} onClick={close}>
      <span className="crm-guide-icon"><Icon size={20} aria-hidden="true"/></span>
      <span><strong>{title}</strong><small>{description}</small></span>
      <ArrowUpRight size={16} aria-hidden="true"/>
    </Link></li>)}</ul>
}
