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

/** Флаг раздела сотрудников «Задачи». @spec 010-app-layout @task T15 @remove При выводе раздела. */
export const STAFF_TASKS_SECTION = 'app.section.staff-tasks'

/** Флаг раздела сотрудников «Кампании». @spec 010-app-layout @task T15 @remove При выводе раздела. */
export const STAFF_CAMPAIGNS_SECTION = 'app.section.staff-campaigns'

/** Флаг раздела сотрудников «Команда». @spec 010-app-layout @task T15 @remove При выводе раздела. */
export const STAFF_TEAM_SECTION = 'app.section.staff-team'

/** Флаг раздела сотрудников «Витрина». @spec 010-app-layout @task T15 @remove При выводе раздела. */
export const STAFF_SHOWCASE_SECTION = 'app.section.staff-showcase'

/** Флаг раздела сотрудников «Статистика». @spec 010-app-layout @task T15 @remove При выводе раздела. */
export const STAFF_STATS_SECTION = 'app.section.staff-stats'

export const sectionFlags = [
  DASHBOARD_SECTION,
  MY_CAMPAIGNS_SECTION,
  STATS_SECTION,
  ORGANIZATION_SECTION,
  STAFF_TASKS_SECTION,
  STAFF_CAMPAIGNS_SECTION,
  STAFF_TEAM_SECTION,
  STAFF_SHOWCASE_SECTION,
  STAFF_STATS_SECTION,
] as const
