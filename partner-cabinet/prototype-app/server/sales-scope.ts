// Доступ к модерации имеет приоритет над сохранённой ролью продаж.
export const salesMembers = `members as (
  select email,branch,role from sales_members where email not in
    (select email from v4_staff_members union all select value from json_each(:excluded))
)`

export const salesMatch = `(:branch='' or m.branch=:branch) and (:manager='' or m.email=:manager)
  and (:lead='' or m.branch=(select branch from members where role='lead' and email=:lead and branch<>''))`
