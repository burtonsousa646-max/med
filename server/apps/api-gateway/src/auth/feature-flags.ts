/**
 * Управляет доступностью главной страницы.
 * @spec 010-app-layout
 * @task T3
 * @remove При выводе раздела.
 */
export const DASHBOARD_SECTION = 'app.section.dashboard'

/**
 * Управляет доступностью раздела «Мои кампании».
 * @spec 010-app-layout
 * @task T3
 * @remove При выводе раздела.
 */
export const MY_CAMPAIGNS_SECTION = 'app.section.my-campaigns'

/**
 * Управляет доступностью статистики.
 * @spec 010-app-layout
 * @task T3
 * @remove При выводе раздела.
 */
export const STATS_SECTION = 'app.section.stats'

/**
 * Управляет доступностью раздела организации.
 * @spec 010-app-layout
 * @task T3
 * @remove При выводе раздела.
 */
export const ORGANIZATION_SECTION = 'app.section.organization'

export const sectionFlags = [
  DASHBOARD_SECTION,
  MY_CAMPAIGNS_SECTION,
  STATS_SECTION,
  ORGANIZATION_SECTION,
] as const
