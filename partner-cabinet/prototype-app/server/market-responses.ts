import { addCounts, dailySummary, emptyCounts, type MarketBucket, type MarketPeriod, type MarketRange, type MarketWindow } from '../shared/market-period.ts'
import { normalizeBusinessWebsite } from '../shared/campaign-business.ts'
import { db } from './db.ts'
import { moscowDay, type MarketResponseReport } from '../shared/cabinet-dashboard.ts'

// Coverage starts when this database gains action tracking. Historical selection keys carry no dates.
export function initializeMarketResponses() {
  db.exec(`create table if not exists market_measurement (id integer primary key check(id=1), started_at integer not null);
    insert or ignore into market_measurement values(1,unixepoch('subsec')*1000);
    create table if not exists market_measured_offers (
      id text primary key references market_publications(submission_id) on delete cascade,
      first_live integer not null, last_live integer
    );
    insert or ignore into market_measured_offers
      select submission_id,max(published_at,started_at),null from market_publications,market_measurement
      where published_at is not null and (until_day='' or until_day>=date('now','+3 hours'));
    create table if not exists market_actions (
      submission_id text not null references market_measured_offers(id) on delete cascade,
      event_id text not null, kind text not null check(kind in ('open','reveal','site','route')),
      occurred_at integer not null, primary key(submission_id,event_id)
    ) without rowid;
    create index if not exists market_actions_period on market_actions(submission_id,occurred_at);
    create table if not exists market_impression_measurement (id integer primary key check(id=1), started_at integer not null);
    insert or ignore into market_impression_measurement values(1,unixepoch('subsec')*1000);
    create table if not exists market_exposures (
      submission_id text not null references market_measured_offers(id) on delete cascade,
      exposure_id text not null, placement text not null check(placement in ('market','landing')),
      seen_at integer not null, clicked integer not null check(clicked in (0,1)), primary key(submission_id,exposure_id)
    ) without rowid;
    create index if not exists market_exposures_period on market_exposures(submission_id,seen_at);`)
}

export function observePublication(id:string,live:boolean,now:number) {
  if (live) db.prepare('insert into market_measured_offers values(?,?,null) on conflict(id) do update set last_live=null').run(id,now)
  else db.prepare('update market_measured_offers set last_live=? where id=? and last_live is null').run(now,id)
}

function responseWindow(email: string, { startAt, endAt, step }: MarketRange): MarketWindow {
  const series = db.prepare(`with events as (
      select a.submission_id id, cast((a.occurred_at-:start)/:step as integer) slot,
        count(*) filter(where kind='open') opens, count(*) filter(where kind='reveal') reveals,
        count(*) filter(where kind='site') sites, count(*) filter(where kind='route') routes,
        0 marketShows, 0 marketClicks
      from campaign_owners o join market_actions a on a.submission_id=o.id
      where o.email=:email and a.occurred_at between :start and :end group by a.submission_id,slot
      union all
      select e.submission_id id, cast((e.seen_at-:start)/:step as integer) slot,
        0,0,0,0,count(*),sum(e.clicked)
      from campaign_owners o join market_exposures e on e.submission_id=o.id
      where o.email=:email and e.placement='market' and e.seen_at between :start and :end group by e.submission_id,slot
    )
    select id,slot as "index",sum(opens) opens,sum(reveals) reveals,sum(sites) sites,sum(routes) routes,
      sum(marketShows) marketShows,sum(marketClicks) marketClicks
    from events group by id,slot order by slot,id`).all({ email, start: startAt, end: endAt, step }) as MarketBucket[]
  const totals = new Map<string, ReturnType<typeof emptyCounts>>()
  for (const point of series) totals.set(point.id, addCounts(totals.get(point.id) ?? emptyCounts(), point))
  const offers = db.prepare(`select s.id, coalesce(json_extract(s.data,'$.offer.title'),'') title,
      coalesce(json_extract(s.data,'$.offer.promo'),'') code, coalesce(json_extract(s.data,'$.business.website'),'') website,
      json_extract(s.data,'$.online') online,
      (m.first_live<=:end and (m.last_live is null or m.last_live>=:start)
        and (p.until_day='' or p.until_day>=date(:start/1000,'unixepoch','+3 hours'))) active
    from campaign_owners owner join v4_submissions s using(id) join market_measured_offers m using(id)
    join market_publications p on p.submission_id=s.id
    where owner.email=:email order by s.submitted_at desc, s.id`).all({ email, start: startAt, end: endAt }) as
      { id: string; title: string; code: string; website: string; online: number | null; active: number }[]
  const items = offers.filter(row => row.active || totals.has(row.id)).map(({ id, title, code, website, online }) => ({
    id, title, code, online: !!online, hasWebsite: !!normalizeBusinessWebsite(website),
    landingShows: 0 as const, landingClicks: 0 as const, ...(totals.get(id) ?? emptyCounts()),
  })).sort((a, b) => b.opens - a.opens)
  return { startAt, endAt, items, series }
}

export function marketResponseReport(email: string, period: MarketPeriod, now: number): MarketResponseReport {
  const since = Number(db.prepare('select started_at from market_measurement where id=1').get()?.started_at ?? 0)
  const impressionSince = Number(db.prepare('select started_at from market_impression_measurement where id=1').get()?.started_at ?? 0)
  const hasCampaigns = !!db.prepare('select 1 from campaign_owners where email=? limit 1').get(email)
  const current = responseWindow(email, period.current)
  return {
    ...current, since, impressionSince, today: moscowDay(now), hasCampaigns,
    daily: dailySummary(period.current, current.series),
    comparison: period.previous && responseWindow(email, period.previous),
  }
}
