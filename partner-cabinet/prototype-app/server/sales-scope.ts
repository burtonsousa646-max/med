// Доступ к модерации имеет приоритет над сохранённой ролью продаж.
export const salesMembers = `members as (
  select email,branch,role from sales_members where email not in
    (select email from v4_staff_members union all select value from json_each(:excluded))
)`
