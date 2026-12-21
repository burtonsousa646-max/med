---
feature: 016-sales-managers
status: review
---
# Работа по согласованному сценарию

## T1. Разделить права и добавить филиалы

**Выполнено локально.** [Требования R1, R3](requirements.md) и [проверки TC1, TC2](test-plan.md).

Связанные изменения — [доступ к продажам](../../../partner-cabinet/prototype-app/server/sales.ts), [регионы](../../../partner-cabinet/prototype-app/shared/sales-regions.ts), [контракт](../../../partner-cabinet/prototype-app/api/openapi.yaml).

## T2. Закрепить клиента за менеджером

**Выполнено локально.** [Требования R2](requirements.md) и [проверки TC2, TC4, TC5](test-plan.md).

Связанные изменения — [формирование и копирование ссылки](../../../partner-cabinet/prototype-app/src/screens/SalesCabinet.tsx), [обработка ссылки](../../../partner-cabinet/prototype-app/src/main.tsx), [регистрация партнёра](../../../partner-cabinet/prototype-app/server/mvp.ts), [передача клиента](../../../partner-cabinet/prototype-app/server/sales.ts).

## T3. Показать воронку команды и отдельного клиента

**Выполнено локально.** [Требования R3, R4, R5, R6](requirements.md) и [проверки TC4, TC5](test-plan.md).

Связанные изменения — [кабинет продаж](../../../partner-cabinet/prototype-app/src/screens/SalesCabinet.tsx), [навигация](../../../partner-cabinet/prototype-app/src/screens/AccountCabinet.tsx), [график](../../../partner-cabinet/prototype-app/src/screens/StaffFunnel.tsx).

## T4. Разрешить публикацию после модерации до оплаты

**Выполнено локально.** [Требования R4, R5](requirements.md) и [проверки TC3, TC4](test-plan.md).

Связанные изменения — [проверка условий](../../../partner-cabinet/prototype-app/server/market.ts), [подтверждение оплаты](../../../partner-cabinet/prototype-app/src/screens/StaffReview.tsx), [список без оплаты](../../../partner-cabinet/prototype-app/src/screens/StaffTasks.tsx).

## T5. Открыть кампанию из списка продаж

**Выполнено локально.** [Требование R7](requirements.md) и [проверка TC6](test-plan.md).

Связанные изменения — [API продаж](../../../partner-cabinet/prototype-app/server/sales.ts), [список кампаний](../../../partner-cabinet/prototype-app/src/screens/SalesCabinet.tsx), [карточка кампании](../../../partner-cabinet/prototype-app/src/screens/SalesCampaign.tsx), [навигация](../../../partner-cabinet/prototype-app/src/screens/AccountCabinet.tsx).

## T6. Объединить управление ролями в «Сотрудниках»

**Выполнено локально.** [Требования R1, R3, R8](requirements.md) и [проверка TC7](test-plan.md). Перенести роли продаж и филиалы в общую таблицу, убрать «Команду» и сохранить права каждой роли.

Связанные изменения — [сотрудники](../../../partner-cabinet/prototype-app/src/screens/StaffTeam.tsx), [маршруты](../../../partner-cabinet/prototype-app/src/screens/MvpSession.tsx), [навигация](../../../partner-cabinet/prototype-app/src/screens/AccountCabinet.tsx), [API](../../../partner-cabinet/prototype-app/server/sales.ts), [контракт](../../../partner-cabinet/prototype-app/api/openapi.yaml).

## T7. Показать аналитику филиала руководителю

**Выполнено локально.** [Требования R3, R6, R7, R9](requirements.md) и [проверка TC8](test-plan.md). Добавить сводку, график и недавние кампании филиала.

Связанные изменения — [обзор филиала](../../../partner-cabinet/prototype-app/src/screens/BranchOverview.tsx), [продажи](../../../partner-cabinet/prototype-app/src/screens/SalesCabinet.tsx), [сервер](../../../partner-cabinet/prototype-app/server/sales.ts), [контракт](../../../partner-cabinet/prototype-app/api/openapi.yaml), [график](../../../partner-cabinet/prototype-app/src/screens/CabinetTrend.tsx).

## T8. Обновить «Все предложения» и добавить сортировки

**Выполнено локально.** [Требования R10, R11](requirements.md) и [проверки TC9, TC10](test-plan.md). Переименовать пункт меню, ограничить настройки по роли, добавить сортировку по филиалу и руководителю.

Связанные изменения — [оболочка](../../../partner-cabinet/prototype-app/src/screens/AccountCabinet.tsx), [предложения](../../../partner-cabinet/prototype-app/src/screens/StaffOffers.tsx), [выборка](../../../partner-cabinet/prototype-app/server/market-catalog.ts), [права](../../../partner-cabinet/prototype-app/server/v4-staff.ts), [контракт](../../../partner-cabinet/prototype-app/api/openapi.yaml).

## T9. Добавить фильтры по филиалу, руководителю и менеджеру

**Выполнено локально.** [Требование R12](requirements.md) и [проверка TC11](test-plan.md). Согласовать отбор с сортировкой R10 и сохранять выбор при возврате из карточки.

Связанные изменения — [предложения](../../../partner-cabinet/prototype-app/src/screens/StaffOffers.tsx), [выборка](../../../partner-cabinet/prototype-app/server/market-catalog.ts), [права](../../../partner-cabinet/prototype-app/server/v4-staff.ts), [контракт](../../../partner-cabinet/prototype-app/api/openapi.yaml).

## T10. Показать менеджера и добавить сортировку по нему

**Выполнено локально.** [Требования R10, R12](requirements.md) и [проверки TC9, TC11](test-plan.md). Добавить колонку «Менеджер» после руководителя, показать ответственного в мобильной карточке и сортировать по его почте с сохранением фильтров.

Связанные изменения — [список](../../../partner-cabinet/prototype-app/src/screens/StaffOffers.tsx), [стили](../../../partner-cabinet/prototype-app/src/screens/v4-staff.css), [сортировки](../../../partner-cabinet/prototype-app/shared/market-catalog.ts), [выборка](../../../partner-cabinet/prototype-app/server/market-catalog.ts), [контракт](../../../partner-cabinet/prototype-app/api/openapi.yaml).

## T11. Добавить фильтры по сотрудникам продаж в «Кампании»

**Выполнено локально.** [Требование R13](requirements.md) и [проверка TC12](test-plan.md). В канбане, списке и аналитике действуют те же фильтры, что и во «Всех предложениях».

Связанные изменения — [фильтры](../../../partner-cabinet/prototype-app/src/screens/SalesFilters.tsx), [канбан](../../../partner-cabinet/prototype-app/src/screens/CampaignBoard.tsx), [список и обзор](../../../partner-cabinet/prototype-app/src/screens/CabinetDashboard.tsx), [общие условия отбора](../../../partner-cabinet/prototype-app/server/sales-scope.ts), [выборка](../../../partner-cabinet/prototype-app/server/cabinet-dashboard.ts), [права](../../../partner-cabinet/prototype-app/server/v4-staff.ts), [контракт](../../../partner-cabinet/prototype-app/api/openapi.yaml).

## T12. Добавить столбцы продаж и сортировку в список кампаний

**Выполнено локально.** [Требование R14](requirements.md) и [проверка TC13](test-plan.md). Администратор видит филиал, руководителей и менеджера. Кампании и предложения используют общую сортировку на сервере и в интерфейсе.

Связанные изменения — [список](../../../partner-cabinet/prototype-app/src/screens/CabinetDashboard.tsx), [столбцы](../../../partner-cabinet/prototype-app/src/screens/SalesFilters.tsx), [выборка](../../../partner-cabinet/prototype-app/server/cabinet-dashboard.ts), [сортировка](../../../partner-cabinet/prototype-app/server/sales-scope.ts), [контракт](../../../partner-cabinet/prototype-app/api/openapi.yaml).
