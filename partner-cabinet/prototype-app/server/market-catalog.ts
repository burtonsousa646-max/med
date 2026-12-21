import { jsonObject, stringArray } from './json-data.ts'
import { isMarketSource, isStoredOffer, storedCatalogCopy, storedMarketCard } from './stored-offer.ts'
import { db } from './db.ts'
import { salesMembers, salesMatch } from './sales-scope.ts'
import { beelineOffers } from '../shared/beeline-benefits.ts'
import { catalogFields, catalogPatch, validCatalogFields, type CatalogRecord, type CatalogOffer, type CatalogSort } from '../shared/market-catalog.ts'
import { keyboardWords, marketQuestion, offerBudgetValue, relatedSearchWords, searchColumns, searchReply, searchWords, spellingWord } from '../shared/market-search.ts'
import { promoDay } from '../shared/mvp-promo.ts'
import { offerTheme } from '../shared/campaign-business.ts'
import type { MarketOffer } from '../shared/market.ts'

export function initializeMarketCatalog() {
  db.exec('begin immediate')
  try {
    db.exec(`create table if not exists market_imports (
      public_id text primary key, published_at integer, until_day text not null, card text not null);
    create table if not exists market_edits (
      entry_key text primary key, patch text not null, version integer not null, updated_by text not null, updated_at integer not null);
    create table if not exists market_search_keys (id integer primary key, entry_key text not null unique);
    create table if not exists market_search_queue (entry_key text primary key);
    create virtual table if not exists market_fts using fts5(brand,headline,category,description,place,terms, tokenize='unicode61', prefix='2 3 4');
    create virtual table temp.market_vocab using fts5vocab(main,market_fts,'col');
    create temp view market_base as
      select public_id entry_key, public_id, published_at, until_day, card from market_imports
      union all select submission_id, public_id, published_at, until_day, card from market_publications;
    create temp view market_catalogue as
      select b.entry_key,b.public_id,b.published_at,b.until_day,
        case when e.patch is null then b.card else json_patch(b.card,e.patch) end card
      from market_base b left join market_edits e on e.entry_key=b.entry_key;`)
    for (const [table,key] of [['market_imports','public_id'],['market_publications','submission_id'],['market_edits','entry_key']]) {
      for (const action of ['insert','update','delete']) {
        const row=action==='delete' ? 'old' : 'new'
        db.exec(`create trigger if not exists ${table}_search_${action} after ${action} on ${table}
          begin insert into market_search_queue values (${row}.${key}) on conflict do nothing; end`)
      }
    }
    const seed=db.prepare(`insert into market_imports values(?,?,?,?) on conflict(public_id) do update set
      published_at=excluded.published_at,until_day=excluded.until_day,card=excluded.card
      where market_imports.card<>excluded.card or market_imports.published_at is not excluded.published_at`)
    for (const card of beelineOffers) {
      if (!card.source) throw new Error('У загруженного предложения билайна отсутствует источник.')
      seed.run(card.id, Date.parse(card.source.fetchedAt), card.offer.until, JSON.stringify(card))
    }
    db.prepare(`update market_imports set published_at=null where published_at is not null and public_id not in (select value from json_each(?))`).run(JSON.stringify(beelineOffers.map(o=>o.id)))
    db.exec(`insert or ignore into market_search_queue select entry_key from market_base
      where card is not null and entry_key not in (select entry_key from market_search_keys)`)
    // Unreviewed submissions already belong to the staff register. Only approved snapshots enter the public view.
    db.function('market_group', {deterministic:true}, raw=>{const t=offerTheme(String(raw ?? ''));return t.title ? t.cat : 'other'})
    db.exec(`create temp view staff_market_base as
      select public_id entry_key, 'beeline' origin, null inn, public_id,published_at,until_day,card from market_imports
      union all select s.id,'partner',json_extract(s.data,'$.business.inn'),p.public_id,p.published_at,coalesce(p.until_day,json_extract(s.data,'$.offer.until'),''),
        coalesce(p.card,json_object('name',coalesce(nullif(c.company,''),json_extract(s.data,'$.business.name')),'offer',json_extract(s.data,'$.offer'),
          'catalog',json_object('brand',nullif(trim(json_extract(s.data,'$.mvp.brandName')),'')),'description',coalesce(nullif(concat_ws(char(10),nullif(json_extract(s.data,'$.mvp.redeemAt'),''),nullif(json_extract(s.data,'$.mvp.terms'),'')),''),json_extract(s.data,'$.mvp.activity')),
          'group',market_group(json_extract(s.data,'$.business.category')), 'category',json_extract(s.data,'$.business.category'),
          'online',json_extract(s.data,'$.online'),'addresses',coalesce(json_extract(s.data,'$.addresses'),json('[]'))))
      from v4_submissions s left join market_publications p on p.submission_id=s.id left join campaign_submission_contracts c on c.submission_id=s.id;
    create temp view staff_market_catalogue as select b.*,coalesce(e.version,0) version,
      case when e.patch is null then b.card else json_patch(b.card,e.patch) end effective
      from staff_market_base b left join market_edits e on e.entry_key=b.entry_key;`)
    db.function('market_offer_price',{deterministic:true},raw=>offerBudgetValue(JSON.parse(String(raw)) as MarketOffer) ?? null)
    db.function('market_fold',{deterministic:true},raw=>String(raw ?? '').toLowerCase().replaceAll('ё','е'))
    db.exec('commit')
  } catch (err) { db.exec('rollback'); throw err }
}

function refreshSearchIndex() {
  if (!db.prepare('select 1 from market_search_queue limit 1').get()) return
  db.exec('begin immediate')
  try {
    const lookup=db.prepare('select card from market_catalogue where entry_key=? and published_at is not null')
    const keyId=db.prepare('select id from market_search_keys where entry_key=?')
    const remember=db.prepare('insert or ignore into market_search_keys(entry_key) values(?)')
    const remove=db.prepare('delete from market_fts where rowid=?')
    const index=db.prepare('insert into market_fts(rowid,brand,headline,category,description,place,terms) values(?,?,?,?,?,?,?)')
    for (const {entry_key} of db.prepare('select entry_key from market_search_queue').all()) {
      remember.run(entry_key)
      const key = keyId.get(entry_key)
      if (!key) throw new Error('В БД отсутствует ключ предложения для поиска.')
      const { id } = key
      remove.run(id)
      const row=lookup.get(entry_key)
      if (row?.card) index.run(id,...searchColumns(storedMarketCard(JSON.parse(String(row.card)))))
    }
    db.exec('delete from market_search_queue; commit')
  } catch (err) { db.exec('rollback'); throw err }
}

export function searchMarket(query:string,offset:number,category='') {
  const {topic,maximum,nearby,discovery}=marketQuestion(query)
  const words=searchWords(topic)
  const eligibility=["c.published_at is not null and (c.until_day='' or c.until_day>=?)"]
  const filters:(number|string)[]=[promoDay()]
  if (category) {eligibility.push("json_extract(c.card,'$.group')=?");filters.push(category)}
  if (maximum!==undefined) {eligibility.push('market_offer_price(c.card)<=?');filters.push(maximum)}
  if (nearby) eligibility.push("json_extract(c.card,'$.online')=0 and json_array_length(c.card,'$.addresses')>0")
  const where=eligibility.join(' and ')
  if (!words.length) {
    if (maximum===undefined && !nearby) return {reply:searchReply(0),items:[],more:false,total:0}
    const from='from market_catalogue c where '+where
    const total=Number(db.prepare('select count(*) n '+from).get(...filters)?.n ?? 0)
    const rows=db.prepare('select c.card '+from+' order by c.published_at desc,c.public_id limit 48 offset ?').all(...filters,offset)
    return {reply:searchReply(total),items:rows.map(r=>JSON.parse(String(r.card)) as MarketOffer),more:offset+rows.length<total,total}
  }
  refreshSearchIndex()
  const term=(word:string)=>'"'+word+'"'+(/^\d+$/.test(word) ? '' : '*')
  // Разговорный подбор опирается на саму выгоду. Исключения в юридическом тексте часто перечисляют неподходящие товары.
  const scope=(expression:string)=>discovery && expression ? '{brand headline category description place} : ('+expression+')' : expression
  const expression=(tokens:string[])=>scope(tokens.map(term).join(' AND '))
  const from=`from market_fts join market_search_keys k on k.id=market_fts.rowid join market_catalogue c on c.entry_key=k.entry_key
    where market_fts match ? and ${where}`
  const count=db.prepare('select count(*) n '+from)
  let expr=expression(words), total=Number(count.get(expr,...filters)?.n ?? 0), correctedSpelling=false
  if (!total) {
    const related=scope(words.map(word=>'('+relatedSearchWords(word).map(term).join(' OR ')+')').join(' AND '))
    total=Number(count.get(related,...filters)?.n ?? 0)
    if (total) expr=related
  }
  if (!total) {
    const layout=expression(keyboardWords(topic))
    if (layout && layout!==expr && (total=Number(count.get(layout,...filters)?.n ?? 0))) {expr=layout;correctedSpelling=true}
  }
  if (!total) {
    const known=db.prepare('select 1 from market_vocab where term>=? and term<? limit 1')
    const vocab=db.prepare("select term from market_vocab where term>=? and term<? and col in ('brand','headline','category') order by doc desc,term limit 500")
    const corrected=words.map(w=>{
      if (w.length<4 || known.get(w,w+'\uffff')) return w
      return spellingWord(w,vocab.all(w[0],w[0]+'\uffff').map(r=>String(r.term)))
    })
    const retry=expression(corrected)
    if (retry!==expr) {expr=retry;total=Number(count.get(expr,...filters)?.n ?? 0);correctedSpelling=total>0}
  }
  const rows=db.prepare('select c.card '+from+' order by bm25(market_fts,16,9,5,3,3,1),c.public_id limit 48 offset ?').all(expr,...filters,offset)
  return {reply:(correctedSpelling ? 'По близкому написанию. ' : '')+searchReply(total),items:rows.map(r=>JSON.parse(String(r.card)) as MarketOffer),more:offset+rows.length<total,total}
}

type RegistryRow = {entry_key:string; origin:CatalogRecord['origin']; public_id:string|null; published_at:number|null; until_day:string; card:string; effective:string; version:number}
/**
 * Читает проекцию предложения для кабинета сотрудника.
 * SQLite возвращает 0/1 для онлайн-признака из черновика и null для отсутствующих правок.
 */
function staffCard(raw: string): CatalogOffer {
  const card = jsonObject(JSON.parse(raw))
  if (!card || typeof card.name !== 'string' || typeof card.group !== 'string' || !isStoredOffer(card.offer)
    || !stringArray(card.addresses)) throw new Error('В БД сохранена некорректная карточка для кабинета сотрудника.')
  return {
    name: card.name, group: card.group, offer: card.offer, addresses: card.addresses,
    online: card.online === true || card.online === 1,
    catalog: storedCatalogCopy(card.catalog),
    ...(typeof card.description === 'string' && { description: card.description }),
    ...(isMarketSource(card.source) && { source: card.source }),
  }
}

function record(row:RegistryRow):CatalogRecord {
  const status=row.until_day && row.until_day<promoDay() ? 'expired' : row.published_at===null ? 'unpublished' : 'published'
  return {key:row.entry_key, origin:row.origin, status,version:row.version, publicId:status==='published' ? row.public_id : null,
    fields:catalogFields(staffCard(row.effective))}
}
type CatalogAccess = {sort:CatalogSort;staffEmails:string[];branch?:string;lead?:string;manager?:string}
export function staffCatalog(query:string,offset:number,status='',admin?:CatalogAccess) {
  const where=`where (?='' or (case when until_day<>'' and until_day<? then 'expired' when published_at is null then 'unpublished' else 'published' end)=?) and (?='' or instr(market_fold(coalesce(json_extract(effective,'$.catalog.brand'),'')||' '||coalesce(json_extract(effective,'$.name'),'')||' '||
    coalesce(json_extract(effective,'$.catalog.benefit'),'')||' '||coalesce(json_extract(effective,'$.offer.title'),'')||' '||entry_key||' '||coalesce(public_id,'')),market_fold(?))>0)`
  const args=[status,promoDay(),status,query,query]
  const page='published_at desc,entry_key limit 40 offset ?'
  if (!admin) {
    const total=Number(db.prepare('select count(*) n from staff_market_catalogue '+where).get(...args)?.n ?? 0)
    const rows=db.prepare('select * from staff_market_catalogue '+where+' order by '+page).all(...args,offset) as RegistryRow[]
    return {items:rows.map(record),total}
  }
  const {branch='',lead='',manager=''}=admin
  const field=admin.sort.endsWith('branch') ? "nullif(m.branch,'')" : admin.sort.endsWith('manager') ? 'm.email' : 'l.leads'
  const direction=admin.sort.startsWith('-') ? 'desc' : 'asc'
  const order=admin.sort ? `${field} is null,market_fold(${field}) ${direction},` : ''
  const members=`with ${salesMembers}, leaders as (
      select branch,group_concat(email,char(10) order by email) leads from members where role='lead' and branch<>'' group by branch
    )`
  const scope=`from staff_market_catalogue c
    left join sales_owners o on o.inn=c.inn
    left join members m on m.email=o.manager
    left join leaders l on l.branch=m.branch
    ${where} and ${salesMatch}`
  const params={excluded:JSON.stringify(admin.staffEmails),branch,manager,lead}
  const total=Number(db.prepare(`${members} select count(*) n ${scope}`).get(params,...args)?.n ?? 0)
  const rows=db.prepare(`${members} select c.*,m.branch,l.leads,m.email as manager ${scope} order by ${order}${page}`)
    .all(params,...args,offset) as (RegistryRow & {branch:string|null;leads:string|null;manager:string|null})[]
  return {items:rows.map(row=>({...record(row),branch:row.branch ?? '',leads:row.leads?.split('\n') ?? [],manager:row.manager ?? ''})),total}
}
export function staffCatalogRecord(key:string) {
  const row=db.prepare('select * from staff_market_catalogue where entry_key=?').get(key) as RegistryRow|undefined
  return row && record(row)
}
export function editMarket(key:string,employee:string,value:unknown) {
  const body = jsonObject(value)
  if (typeof body?.version !== 'number' || !Number.isSafeInteger(body.version) || !validCatalogFields(body.fields)) return {error:'Проверьте поля предложения',status:400 as const}
  db.exec('begin immediate')
  try {
    const row=db.prepare('select * from staff_market_catalogue where entry_key=?').get(key) as RegistryRow|undefined
    if (!row) {db.exec('rollback');return {error:'Предложение не найдено',status:404 as const}}
    if (row.version!==body.version) {db.exec('rollback');return {error:'Предложение изменилось. Обновите форму перед сохранением.',status:409 as const}}
    const patch=catalogPatch(staffCard(row.card),body.fields)
    db.prepare(`insert into market_edits values(?,?,?,?,?) on conflict(entry_key) do update set
      patch=excluded.patch,version=excluded.version,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
      .run(key,JSON.stringify(patch),row.version+1,employee,Date.now())
    const saved = staffCatalogRecord(key)
    if (!saved) throw new Error('Предложение отсутствует после сохранения.')
    db.exec('commit')
    return {saved}
  } catch (err) {db.exec('rollback');throw err}
}
