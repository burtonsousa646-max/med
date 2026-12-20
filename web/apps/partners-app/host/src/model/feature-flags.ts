/** Доступность разделов кабинета. @spec 010-app-layout @task T6 @remove При выводе соответствующего раздела. */
export const SECTION_FLAGS = {
  dashboard: 'app.section.dashboard',
  'my-campaigns': 'app.section.my-campaigns',
  stats: 'app.section.stats',
  organization: 'app.section.organization',
  /** Флаги сотрудников. @spec 010-app-layout @task T15 @remove При выводе разделов. */
  'staff-tasks': 'app.section.staff-tasks',
  'staff-campaigns': 'app.section.staff-campaigns',
  'staff-team': 'app.section.staff-team',
  'staff-showcase': 'app.section.staff-showcase',
  'staff-stats': 'app.section.staff-stats',
} as const
