import { contractMailbox, type ContractInput } from '../../shared/partner-campaign-draft'
import { analytics } from '../analytics'
import { Select } from '../ui'
import { useEffect, useId, useRef, useState, type ReactNode, type SubmitEvent } from 'react'
import { flushSync } from 'react-dom'
import { jsonObject } from '../../shared/json-data'
import { innError } from '../../shared/campaign-business'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftRight, ChevronDown, Download, Eye, FileUp, Mail, Pencil, Search } from 'lucide-react'
import { partnerFieldError, partnerFields, partnerFieldKeys, type PartnerDetails } from '../../shared/partner-details'
import { contractFileLimit, requiredContractFields, type ContractAttachment, type ContractRecord } from '../../shared/campaign-contract'
import { CompanyInnForm, savePartnerCompany, errorMessage, mvpRequest, useMvpSession } from './MvpSession'
import { base as staffBase, staffRequest } from './staff-request'
import { partnerDemo } from './mvp-demo'
import { asAttachment, RequisitesFile, type PendingPhoto } from './RequisitesFile'

const apiUrl: unknown = import.meta.env.VITE_API_URL
const apiBase = (typeof apiUrl === 'string' ? apiUrl : '/api').replace(/\/$/,'') + '/mvp'
export const contractKey=(email:string,id:string)=>['mvp-contract',email,id]
const day=(value:number)=>new Date(value).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'})

type DocumentAction='preview'|'download'|'email'
const signedFileTypes:Record<string,ContractAttachment['type']>={
  pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',
}
function pdfPath(record:ContractRecord,staff=false){return `${staff ? staffBase : apiBase}/contracts/${record.id}/pdf?version=${record.version}`}
function ContractPreview({record,staff=false,onClose}:{record:ContractRecord;staff?:boolean;onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const downloadPath=pdfPath(record,staff)
  const [url,setUrl]=useState(partnerDemo?'':downloadPath+'&view=inline'),[error,setError]=useState('')
  const [downloading,setDownloading]=useState(false)
  const trackDownload=()=>{if(!staff)analytics.event('mvp_contract_action',{action:'download'})}
  async function downloadDemo() {
    trackDownload()
    setDownloading(true)
    setError('')
    try { await (await import('./demo-contract')).downloadDemoContract(record) }
    catch { setError('Не удалось скачать PDF. Попробуйте ещё раз.') }
    finally { setDownloading(false) }
  }
  useEffect(()=>{
    dialog.current?.showModal()
    if(!partnerDemo)return
    let closed=false,blob=''
    void import('./demo-contract').then(m=>m.demoContractUrl(record)).then(value=>{
      if(closed)URL.revokeObjectURL(value);else {blob=value;setUrl(value)}
    }).catch(()=>{if(!closed)setError('Не удалось открыть PDF. Попробуйте скачать его.')})
    return ()=>{closed=true;if(blob)URL.revokeObjectURL(blob)}
  },[record.id,record.version])
  return <dialog ref={dialog} className="mvp-pdf-preview" aria-label="Договор для подписи" onClose={onClose}>
    <div>
      <h3>Договор для подписи</h3>
      <div className="mvp-pdf-preview__actions">
        {partnerDemo
          ? <button type="button" className="bl-btn bl-btn--s" disabled={downloading} onClick={()=>void downloadDemo()}><Download size={16} aria-hidden="true"/>Скачать PDF</button>
          : <a className="bl-btn bl-btn--s" href={downloadPath} download onClick={trackDownload}><Download size={16} aria-hidden="true"/>Скачать PDF</a>}
        <button type="button" className="bl-btn bl-btn--s" onClick={()=>dialog.current?.close()}>Закрыть</button>
      </div>
    </div>
    {error&&<p role="alert" className="bl-error">{error}</p>}
    {url?<iframe title="Договор в формате PDF" src={url}/>:!error&&<p role="status">Открываем PDF…</p>}
  </dialog>
}
export function ContractDocument({record,staff=false,onChange}:{record:ContractRecord;staff?:boolean;onChange?:(r:ContractRecord)=>void}) {
  const client=useQueryClient(),[working,setWorking]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
  const [preview,setPreview]=useState(false),[reuseFor,setReuseFor]=useState<string|null>(null)
  const confirmation=`${record.id}:${record.version}:${record.signedCopyAt ?? ''}`
  const reusable=reuseFor===confirmation
  const path='/contracts/'+record.id
  async function action(which:'email'|'confirm'|'download') {
    if(working)return
    if(!staff && which!=='confirm')analytics.event('mvp_contract_action',{action:which})
    setWorking(true);setMessage('');setError('')
    try {
      if(which==='download'){
        const {downloadDemoContract}=await import('./demo-contract')
        await downloadDemoContract(record)
      } else if(which==='email') {
        if(staff)await staffRequest(path+'/email',{body:{version:record.version}})
        else await mvpRequest(path+'/email',{version:record.version},record.email)
        setMessage('Договор отправлен на '+record.email)
      } else {
        const next=await staffRequest<ContractRecord>(path+'/confirm',{body:{version:record.version,signedCopyAt:record.signedCopyAt??null,reusable}})
        onChange?.(next)
        void client.invalidateQueries({queryKey:['v4-staff']})
        setMessage('Получение подписанного договора подтверждено.')
      }
    }catch(e){setError(errorMessage(e))}finally{setWorking(false)}
  }
  async function upload(file:File) {
    if(working || !record.submissionId || record.signedAt)return
    setMessage('');setError('')
    const extension=/\.([^.]+)$/.exec(file.name)?.[1].toLowerCase()??''
    let validation=''
    if(file.size>contractFileLimit)validation='Файл больше 3 МБ. Уменьшите его или выберите другой.'
    else if(!Object.hasOwn(signedFileTypes,extension))validation='Выберите файл в формате PDF, PNG или JPG.'
    else if(!file.size)validation='Файл пуст. Выберите другой.'
    else if(file.name.length>200)validation='Сократите название файла до 200 символов и выберите его снова.'
    if(validation) {
      analytics.event('mvp_signed_copy_result', { result: 'error' })
      setError(validation)
      return
    }
    setWorking(true)
    try {
      const attachment=await asAttachment(file,signedFileTypes[extension])
      const next=await mvpRequest<ContractRecord>(path+'/signed-copy',{version:record.version,file:attachment},record.email)
      const receiptKey=['mvp-receipt',record.email,record.submissionId]
      client.setQueryData<{contract?:ContractRecord}>(receiptKey,previous=>previous&&{...previous,contract:next})
      client.setQueryData(contractKey(record.email,record.id),next)
      void client.invalidateQueries({queryKey:receiptKey})
      void client.invalidateQueries({queryKey:['mvp-campaigns',record.email,'dashboard']})
      analytics.event('mvp_signed_copy_result', { result: 'success' })
      setMessage('Подписанный экземпляр загружен.')
    } catch (e) {
      analytics.event('mvp_signed_copy_result', { result: 'error' })
      const status=jsonObject(e)?.status
      if(status===413)setError('Файл больше 3 МБ. Уменьшите его или выберите другой.')
      else if(status===422)setError('Проверьте, открывается ли файл как PDF, PNG или JPG. Выберите другой файл.')
      else if(status===409)setError(errorMessage(e))
      else setError('Не удалось загрузить файл. Выберите его ещё раз.')
    } finally { setWorking(false) }
  }
  const signing=!staff&&!partnerDemo&&!record.signedAt&&!!record.submissionId
  const metadata=<dl className="staff-fields"><div><dt>Компания</dt><dd>{record.company}</dd></div><div><dt>ИНН</dt><dd>{record.inn}</dd></div>
      <div><dt>Версия договора</dt><dd>{record.version} · {day(record.createdAt)}</dd></div>
      {record.attachmentName&&<div><dt>Приложение с реквизитами</dt><dd>{record.attachmentName}</dd></div>}
      {!signing&&record.signedCopyName&&<div><dt>Подписанный экземпляр</dt><dd>{record.signedCopyName}
        {staff&&<> · <a href={`${staffBase}${path}/signed-copy?version=${record.version}`} download>Скачать подписанный экземпляр</a></>}
      </dd></div>}
      {staff&&record.signedBy&&<div><dt>Подтвердил получение</dt><dd>{record.signedBy}</dd></div>}</dl>
  const confirmationControls=staff&&!record.signedAt&&<>
      <label className="bl-check">
        <input type="checkbox" checked={reusable} disabled={working} onChange={event=> { setReuseFor(event.target.checked?confirmation:null); }}/>
        <span className="bl-check__box" aria-hidden="true"/>
        <span>Разрешить использовать договор в следующих кампаниях этого партнёра</span>
      </label>
      <button type="button" className="sf-action sf-primary" disabled={working} onClick={()=>void action('confirm')}>Подтвердить получение подписанного договора</button>
    </>
  return <div className="bl-stack" aria-busy={working}>
    {signing?<div className="mvp-signing">
      {record.signedCopyName?<p className="mvp-signed-copy"><FileUp size={18} aria-hidden="true"/><span>{record.signedCopyName}</span></p>:
        <h3 className="bl-h4">1. Скачайте и подпишите договор</h3>}
      <a className={'bl-btn'+(record.signedCopyName?'':' bl-btn--primary')} href={pdfPath(record)} download onClick={()=> { analytics.event('mvp_contract_action',{action:'download'}); }}><Download size={16}/>Скачать договор</a>
      {!record.signedCopyName&&<h3 className="bl-h4">2. Загрузите подписанный файл</h3>}
      <div className="mvp-copy-upload">
        <label className="bl-btn mvp-file" aria-disabled={working}><FileUp size={16} aria-hidden="true"/>{record.signedCopyName?'Заменить подписанный экземпляр':'Загрузить подписанный экземпляр'}
          <input type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={working}
            onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void upload(file)}}/>
        </label>
        <small>PDF, PNG или JPG до 3 МБ</small>
      </div>
      {error&&<p role="alert" className="bl-error">{error}</p>}
      <details className="mvp-document-info"><summary>Данные договора</summary>{metadata}</details>
    </div>:<>
      {(!staff||record.signedAt)&&<p>{record.signedAt?'Менеджер подтвердил подпись · '+day(record.signedAt):'Договор сформирован.'}</p>}
      {!staff&&partnerDemo&&!record.signedAt&&<p>Скачайте договор, подпишите и отправьте экземпляр на <a href={'mailto:'+contractMailbox+'?subject='+encodeURIComponent('Подписанный договор '+record.id)}>{contractMailbox}</a>.</p>}
      {staff&&!record.signedAt&&<p>{record.signedCopyName?'Скачайте экземпляр и проверьте подпись. После подтверждения кампания перейдёт на модерацию.':'Подтвердите получение договора, когда партнёр пришлёт подписанный экземпляр.'}</p>}
      {metadata}
    </>}
    {staff&&!record.signedAt&&!record.signedCopyName&&record.submissionId&&!partnerDemo
      ? <details className="sf-manual"><summary>Получили договор вне кабинета?</summary>{confirmationControls}</details>
      : confirmationControls}
    {preview&&<ContractPreview record={record} staff={staff} onClose={()=> { setPreview(false); }}/>}
    <div className="bl-row"><button type="button" className="bl-btn" onClick={()=> { if(!staff)analytics.event('mvp_contract_action',{action:'preview'}); setPreview(true); }}>Показать договор</button>{partnerDemo?<button type="button" className="bl-btn" disabled={working} onClick={()=>void action('download')}><Download size={16}/>Скачать договор</button>
      :!signing&&<a className="bl-btn" href={pdfPath(record,staff)} download onClick={()=> { if(!staff)analytics.event('mvp_contract_action',{action:'download'}); }}><Download size={16}/>Скачать договор</a>}
      <button type="button" className="bl-btn" disabled={working||partnerDemo} onClick={()=>void action('email')}><Mail size={16}/>{staff?'Отправить партнёру на почту':'Отправить мне на почту'}</button></div>
    <small>{partnerDemo?'Отправка почты доступна в кабинете с сервером.':'Адрес получателя · '+record.email}</small>
    {message&&<p role="status">{message} {!staff&&message.startsWith('Договор отправлен')&&['http://127.0.0.1:5184','http://localhost:5184'].includes(location.origin)&&<a href={'/api/local-contract-mail/'+record.id} download>Скачать вложение из тестовой почты</a>}</p>}{!signing&&error&&<p role="alert">{error}</p>}
  </div>
}

function RequisitesSummary({inn,fields}:{inn:string;fields:PartnerDetails}) {
  const otherKeys=partnerFieldKeys.filter(key=>key!=='legalName'&&key!=='kpp'&&key!=='ogrn'&&fields[key]?.trim())
  return <section className="mvp-requisites-summary" aria-label="Реквизиты компании">
    {fields.legalName&&<h3>{fields.legalName}</h3>}
    <dl className="mvp-requisites-ids">
      <div><dt>ИНН</dt><dd>{inn}</dd></div>
      {inn.length===10&&fields.kpp&&<div><dt>КПП</dt><dd>{fields.kpp}</dd></div>}
      {fields.ogrn&&<div><dt>{inn.length===12?'ОГРНИП':'ОГРН'}</dt><dd>{fields.ogrn}</dd></div>}
    </dl>
    {!!otherKeys.length&&<details>
      <summary>Все реквизиты<ChevronDown size={15} aria-hidden="true"/></summary>
      <dl className="mvp-requisites-extra">{otherKeys.map(key=><div key={key}><dt>{partnerFields[key].label}</dt><dd>{fields[key]}</dd></div>)}</dl>
    </details>}
  </section>
}

type DetailKey=keyof PartnerDetails
const manualGroups=[
  {title:'Регистрационные данные',keys:['legalName','kpp','ogrn','legalAddress','taxSystem']},
  {title:'Подписант',keys:['signer','signerRole']},
  {title:'Банковские реквизиты',keys:['bank','bik','account','correspondentAccount']},
] as const

const taxRegimes=[
  ['ОСНО','Общая система'],['УСН','Упрощённая система'],['АУСН','Автоматизированная УСН'],
  ['ЕСХН','Единый сельскохозяйственный налог'],
]
const entrepreneurRegimes=[['ПСН','Патентная система'],['НПД','Налог на профессиональный доход']]

function RequisiteInput({label,value,onChange,error,required,mode='text',autoFocus=false,limit=2000}:{
  label:string;value:string;onChange:(value:string)=>void;error:string;required:boolean;mode?:'text'|'tel'|'numeric';autoFocus?:boolean;limit?:number
}){
  const id=useId()
  const [touched,setTouched]=useState(!!value && !!error)
  const show=!!error && (touched || mode==='numeric' && /\D/.test(value))
  return <div className="mvp-requisite-input">
    <label className="bl-field">
      <span className="bl-field__label">{label}</span>
      <input className="bl-input" required={required} maxLength={limit} inputMode={mode} value={value}
        aria-invalid={show||undefined} aria-describedby={show?id:undefined} autoFocus={autoFocus}
        onChange={e=> { onChange(e.target.value); }} onBlur={()=> { setTouched(true); }} onPaste={()=> { setTouched(true); }} onInvalid={()=> { setTouched(true); }}
        ref={el=>{el?.setCustomValidity(error)}}/>
    </label>
    {show&&<small id={id} className="bl-error" aria-live="polite">{error}</small>}
  </div>
}

function TaxSystemField({inn,value,onChange,required}:{inn:string;value:string;onChange:(value:string)=>void;required:boolean}) {
  const options=inn.length===12?[...taxRegimes,...entrepreneurRegimes]:taxRegimes
  const [enterOther,setEnterOther]=useState(false)
  const other=enterOther||!!value&&!options.some(([code])=>code===value)
  return <div className="mvp-tax-system">
    <label className="bl-field"><span className="bl-field__label">{partnerFields.taxSystem.label}</span>
      <Select aria-label={partnerFields.taxSystem.label} required={required} value={other?'other':value} onChange={e=>{
        const code=e.target.value
        setEnterOther(code==='other')
        onChange(code==='other'?'':code)
      }}>
        <option value="" disabled>Выберите режим</option>
        {options.map(([code,label])=><option key={code} value={code}>{code} — {label}</option>)}
        <option value="other">Другой вариант</option>
      </Select>
    </label>
    {other&&<RequisiteInput label="Укажите режим или сочетание режимов" required={required} value={value}
      onChange={onChange} error={partnerFieldError('taxSystem',value,inn,required)}/>}
  </div>
}

function ContractField({field,inn,value,required,onChange,autoFocus=false}:{
  field:DetailKey;inn:string;value:string;required:boolean;onChange:(value:string)=>void;autoFocus?:boolean
}){
  if(field==='taxSystem')return <TaxSystemField inn={inn} value={value} required={required} onChange={onChange}/>
  const definition=partnerFields[field]
  const label=innError(inn)?definition.label
    :field==='ogrn'?(inn.length===12?'ОГРНИП':'ОГРН')
    :field==='legalAddress'?(inn.length===12?'Адрес регистрации':'Юридический адрес')
    :definition.label
  return <RequisiteInput label={label} required={required} value={value} onChange={onChange}
    error={partnerFieldError(field,value,inn,required)} autoFocus={autoFocus}
    mode={'digits' in definition?'numeric':field==='contactPhone'?'tel':'text'}/>
}

function Requisites({id,initial,record,onSave,onSubmitCampaign,onSubmitError,file,fileSource,fileFields,setFile,editing,setEditing,overrides,setDraft,onReading,fileBusy,beforeGenerate,changeInn,openDocument,manualInn,pendingPhoto,rightsHolder,setRightsHolder,allowAttachment=false}:{
  onSubmitCampaign:(record:ContractRecord)=>Promise<void>;
  onSubmitError:(error:unknown)=>Promise<void>;
  pendingPhoto:PendingPhoto;
  rightsHolder?:ContractInput['rightsHolder'];setRightsHolder:(value:ContractInput['rightsHolder'])=>void;
  allowAttachment?:boolean;manualInn?:{value:string;change:(inn:string)=>void};id:string;initial:PartnerDetails;record:ContractRecord|null;onSave:(r:ContractRecord)=>void;file?:ContractAttachment;fileSource?:ContractInput['fileSource'];fileFields?:PartnerDetails;setFile:(file?:ContractAttachment,source?:ContractInput['fileSource'],fields?:PartnerDetails)=>void;overrides?:PartnerDetails;setDraft:(value:PartnerDetails|undefined)=>void;
  onReading:(busy:boolean)=>void;fileBusy:boolean;beforeGenerate:()=>Promise<number>;editing:boolean;setEditing:(value:boolean)=>void;changeInn?:()=>void;openDocument:(r:ContractRecord,action:DocumentAction)=>Promise<void>
}){
  const session=useMvpSession(), inn=manualInn?.value??record?.inn??session.profile?.inn??''
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const originalFile=useRef({file,fileSource,fileFields})
  const fields={...initial,...overrides}
  const partnerIsRightsHolder=rightsHolder?.inn===inn ? rightsHolder.partnerIsRightsHolder : record?.partnerIsRightsHolder===true
  const required=requiredContractFields(inn)
  const applicable=partnerFieldKeys.filter(k=>k!=='kpp'||inn.length!==12)
  const optional=applicable.filter(k=>!required.includes(k))
  const orderedKeys=[...manualGroups.flatMap(group=>group.keys.filter(key=>required.includes(key))), ...optional]
  const visibleKeys=orderedKeys.filter(k=>partnerFieldError(k,initial[k]??'',inn,required.includes(k)) ||
    partnerFieldError(k,fields[k]??'',inn,required.includes(k)))
  const summary=Object.fromEntries(Object.entries(fields).filter(([k])=>!visibleKeys.includes(k as DetailKey)))
  const additional=useRef<HTMLDetailsElement>(null)
  function field(key:DetailKey) {
    return <ContractField key={key} field={key} inn={inn} value={fields[key]??''} required={required.includes(key)}
      autoFocus={!manualInn&&key==='legalName'} onChange={value=> { setDraft({...(manualInn?fields:overrides),[key]:value}); }}/>
  }
  function startEditing() {
    originalFile.current={file,fileSource,fileFields}
    setError('')
    setEditing(true)
  }
  function cancelEditing() {
    if(record)setFile(originalFile.current.file,originalFile.current.fileSource,originalFile.current.fileFields)
    setError('')
    setEditing(false)
  }
  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if(busy||fileBusy)return
    setError('')
    const form=e.currentTarget
    if(!form.checkValidity()){
      analytics.event('mvp_validation_error', { stage: 'requisites', error_count: form.querySelectorAll('input:invalid,select:invalid').length })
      if(additional.current?.querySelector('input:invalid'))additional.current.open=true
      const first=form.querySelector<HTMLElement>('input:invalid,select:invalid')
      const target=first?.hidden?first.parentElement?.querySelector<HTMLElement>('[role=combobox]'):first
      target?.focus()
      target?.scrollIntoView({block:'center'})
      return
    }
    setBusy(true);onReading(true)
    const button = e.nativeEvent.submitter
    const value = button instanceof HTMLButtonElement ? button.value : ''
    const action = value === 'send' || value === 'download' || value === 'email' ? value : 'preview'
    try {
      const draftVersion=await beforeGenerate()
      const prepared=await mvpRequest<ContractRecord>('/contracts/'+id,{draftVersion,inn,details:fields,attachment:file,version:record?.version??0,partnerIsRightsHolder},
        session.email,action==='send'?AbortSignal.timeout(30_000):undefined)
      analytics.event('mvp_contract_ready', { action })
      flushSync(()=> { onSave(prepared); })
      if(action==='send')await onSubmitCampaign(prepared)
      else await openDocument(prepared,action)
    } catch (err) {
      analytics.event('mvp_contract_error')
      if(action==='send')await onSubmitError(err)
      else setError(errorMessage(err))
    } finally { setBusy(false); onReading(false) }
  }
  return <form id="campaign-requisites" className="bl-stack mvp-contract-form" aria-busy={busy} noValidate onSubmit={event => void submit(event)}>
    {manualInn || editing ? <>
      {!manualInn && !record && <p>ИНН {inn}</p>}
      {manualGroups.map(({title,keys},index)=><fieldset key={title} className="mvp-contract-fields" disabled={busy||fileBusy}>
        <legend>{title}</legend>
        {index===0&&manualInn&&<RequisiteInput label="ИНН компании или ИП" mode="numeric" required value={inn}
          limit={64} error={innError(inn)} onChange={value=> { manualInn.change(value.trim()); }}/>}
        {keys.filter(k=>required.includes(k)).map(field)}
      </fieldset>)}
      <details className="mvp-requisites-optional" ref={additional}>
        <summary>Дополнительные сведения</summary>
        <fieldset className="mvp-contract-fields" aria-label="Необязательные поля" disabled={busy||fileBusy}>
          {optional.map(field)}
        </fieldset>
      </details>
      {manualInn && session.profile && !innError(inn) && session.profile.inn!==inn && <p className="bl-caption">После формирования договора эта компания станет текущей в кабинете.</p>}
    </> : <>
      <div className="mvp-company-overview">
        <RequisitesSummary inn={inn} fields={summary}/>
        <div className="mvp-requisites-actions">
          <button type="button" className="mvp-requisite-link" disabled={busy||fileBusy} onClick={startEditing}><Pencil size={15} aria-hidden="true"/>Изменить реквизиты</button>
          {!record&&changeInn&&<button type="button" className="mvp-requisite-link" disabled={busy||fileBusy} onClick={changeInn}><ArrowLeftRight size={15} aria-hidden="true"/>Указать другой ИНН</button>}
        </div>
      </div>
      {visibleKeys.length>0&&<fieldset className="mvp-contract-fields" aria-label="Редактирование реквизитов" disabled={busy||fileBusy}>
        <legend>Дополните реквизиты</legend>
        {visibleKeys.map(field)}
      </fieldset>}
    </>}
    {!manualInn&&<>
        {allowAttachment&&<RequisitesFile pendingPhoto={pendingPhoto} onReading={onReading} name={fileSource?.name ?? file?.name} disabled={busy}
          onRemove={()=> { setFile(undefined); }} onAttach={image=> { setFile(image,fileSource); }}
          onImport={(result,source,annex)=>{
            if(result.inn && result.inn!==inn)throw new Error('ИНН в файле отличается от ИНН договора. Проверьте файл.')
            if(!result.inn)throw new Error('Не удалось проверить ИНН. Выберите файл с ИНН компании.')
            const previous={...initial,...fileFields}
            const edited=Object.fromEntries(Object.entries(overrides??{}).filter(([key,value])=>value!==previous[key as DetailKey]))
            setFile(annex,source,result.details)
            setDraft(record?{...result.details,...edited}:edited)
          }}/>}
      {record?.attachmentName&&!file&&<small>Чтобы включить прежнее приложение в новую версию, выберите файл снова.</small>}
    </>}
    <label className="bl-check">
      <input type="checkbox" checked={partnerIsRightsHolder} disabled={busy||fileBusy||!!innError(inn)}
        onChange={e=> { setRightsHolder({inn,partnerIsRightsHolder:e.target.checked}); }}/>
      <span className="bl-check__box" aria-hidden="true"/>
      <span>Партнёр является правообладателем зарегистрированного товарного знака</span>
    </label>
    {error&&<p role="alert" className="bl-error">{error}</p>}
    <div className="mvp-requisites-actions mvp-document-actions" role="group" aria-label="Действия с договором">
      <button type="submit" value="preview" className="bl-btn bl-btn--s" disabled={busy||fileBusy}><Eye size={16} aria-hidden="true"/>{busy?'Подготавливаем…':'Показать договор'}</button>
      <button type="submit" value="download" className="bl-btn bl-btn--s" disabled={busy||fileBusy}><Download size={16} aria-hidden="true"/>Скачать договор</button>
      <button type="submit" value="email" className="bl-btn bl-btn--s" disabled={busy||fileBusy||partnerDemo}><Mail size={16} aria-hidden="true"/>Отправить мне на почту</button>
      {!manualInn&&editing&&<button type="button" className="bl-btn" disabled={busy||fileBusy} onClick={cancelEditing}>Отмена</button>}
    </div>
  </form>
}

const contractMethods=[
  {value:'inn',label:'По ИНН',Icon:Search},
  {value:'file',label:'Из файла',Icon:FileUp},
  {value:'manual',label:'Вручную',Icon:Pencil},
] as const

export function ContractStep({id,record,onSave,onSubmitCampaign,onSubmitError,input,update,onReading,fileBusy,beforeGenerate,children}:{
  id:string
  record:ContractRecord|null
  onSave:(record:ContractRecord)=>void
  onSubmitCampaign:(record:ContractRecord)=>Promise<void>
  onSubmitError:(error:unknown)=>Promise<void>
  input:ContractInput
  update:(patch:Partial<ContractInput>)=>void
  onReading:(busy:boolean)=>void
  fileBusy:boolean
  beforeGenerate:()=>Promise<number>
  children:(company:string)=>ReactNode
}){
  const session=useMvpSession(),{method='inn',editing=false,attachment:file}=input
  const [photo,setPhoto]=useState<ContractAttachment>()
  const pendingPhoto={photo,setPhoto}
  const tabsId=useId()
  const [preview,setPreview]=useState<ContractRecord|null>(null),[delivery,setDelivery]=useState<{text:string;error?:boolean}|null>(null)
  async function openDocument(r:ContractRecord,action:DocumentAction){
    setDelivery(null)
    analytics.event('mvp_contract_action',{action})
    if(action==='preview'){setPreview(r);return}
    if(action==='email'){
      try{await mvpRequest('/contracts/'+id+'/email',{version:r.version},session.email);setDelivery({text:'Договор отправлен на '+r.email})}
      catch(e){setDelivery({text:errorMessage(e),error:true})}
    }else if(partnerDemo){await (await import('./demo-contract')).downloadDemoContract(r)}
    else {const link=document.createElement('a');link.href=pdfPath(r);link.download='';link.click()}
  }
  const setFile=(attachment?:ContractAttachment,fileSource?:ContractInput['fileSource'],...replacement: [PartnerDetails?])=> { update({attachment,fileSource,...(replacement.length ? {fileFields:replacement[0],companyName:replacement[0]?.legalName?.slice(0,80)??input.companyName} : {})}); }
  function setEditing(next:boolean) {
    if(next){
      update({editing:true,beforeEdit:{fields:input.fields,partnerIsRightsHolder:input.rightsHolder?.inn===input.confirmedInn && !!input.rightsHolder?.partnerIsRightsHolder}})
    }else{
      const inn=input.confirmedInn
      update({editing:false,fields:input.beforeEdit?.fields,beforeEdit:undefined,
        rightsHolder:!record && inn && input.beforeEdit?.partnerIsRightsHolder?{inn,partnerIsRightsHolder:true}:undefined})
    }
  }
  const setRightsHolder=(rightsHolder:ContractInput['rightsHolder'])=> { update({rightsHolder,...(record&&rightsHolder&&{inn:record.inn})}); }
  const resetRightsHolderFor=(inn:string)=>input.rightsHolder?.inn===inn ? {} : {rightsHolder:undefined}
  const fileMismatch=method==='file' && !!input.fileSource?.inn && input.fileSource.inn!==input.inn
  const confirmed=!!session.profile && input.confirmedInn===session.profile.inn && !fileMismatch
  const useRegistry=confirmed && !record && method==='inn'
  const defaults=useQuery({queryKey:['contract-defaults',session.email,id,input.confirmedInn],queryFn:()=>mvpRequest<PartnerDetails>('/contracts/defaults',undefined,session.email),enabled:useRegistry,retry:false})
  // В старых черновиках ручной ввод хранился в общих полях.
  const manual=input.manual??(method==='manual'
    ? {inn:input.inn??'',fields:{legalName:input.companyName||(confirmed?session.profile?.company:'')||'',...input.fields}}
    : {inn:'',fields:{}})
  function selectMethod(value:NonNullable<ContractInput['method']>) {
    if(value===method)return
    analytics.event('mvp_requisites_method', { method: value })
    const lookupInn=method==='inn'?input.inn:input.lookupInn
    const fileInn=input.fileSource?.enteredInn??input.fileSource?.inn
    const inn=value==='file'?fileInn??'':lookupInn??''
    const seed=value==='manual' && !manual.inn && !Object.values(manual.fields).some((value: unknown) => typeof value === 'string' && value.trim())
    const nextManual=seed?{inn:lookupInn??'',fields:{}}:manual
    update({method:value,editing:false,confirmedInn:undefined,lookupInn,inn,
      ...((value==='manual'||method==='manual')&&{manual:nextManual}),
      ...(input.rightsHolder?.inn!==nextManual.inn && resetRightsHolderFor(inn))})
  }
  async function prepareManual() {
    const {inn,fields}=manual
    const company=fields.legalName?.trim().slice(0,80) ?? '',addr=fields.legalAddress?.trim().slice(0,200) ?? ''
    if(company.length<2)throw new Error('Укажите полное наименование компании или ИП.')
    // Сначала сохраняем ИНН для привязки к версии черновика. До успешного ответа оставляем файл на месте.
    flushSync(()=> { update({inn,manual,confirmedInn:undefined}); })
    const version=await beforeGenerate()
    await savePartnerCompany(session,{...((session.profile?.inn===inn)&&session.profile),inn,company,addr},{draftId:id,draftVersion:version})
    flushSync(()=> { update({confirmedInn:inn,companyName:company,fields:undefined,attachment:undefined,fileSource:undefined,fileFields:undefined}); })
    return beforeGenerate()
  }
  const savePrepared=(r:ContractRecord)=>{onSave(r);update({editing:false,fields:undefined,beforeEdit:undefined,manual:undefined,rightsHolder:undefined,lookupInn:undefined})}
  if(record&&(!editing||record.signedAt||record.submissionId))return <>{preview&&<ContractPreview record={preview} onClose={()=> { setPreview(null); }}/>}<ContractDocument record={record}/>{delivery&&<p role={delivery.error?'alert':'status'} className={delivery.error?'bl-error':undefined}>{delivery.text}</p>}{!record.signedAt&&!record.submissionId&&<button className="mvp-requisite-link" type="button" onClick={()=> { setEditing(true); }}><Pencil size={15} aria-hidden="true"/>Изменить реквизиты</button>}{children(record.company)}</>
  if(!record&&(!confirmed||method==='manual'))return <><div className="mvp-contract-entry" data-method={method}>
    <p className="bl-body bl-secondary" id={tabsId+'-hint'}>Заполните реквизиты по ИНН, загрузите карточку компании или внесите данные вручную. Чтобы продолжить позже, сохраните черновик.</p>
    <div className="mvp-method-tabs" role="tablist" aria-label="Способ заполнения реквизитов" aria-describedby={tabsId+'-hint'}>
      {contractMethods.map(({value,label,Icon},index)=><button key={value} id={tabsId+'-tab-'+value} role="tab" type="button"
        aria-selected={method===value} aria-controls={tabsId+'-panel-'+value} tabIndex={method===value?0:-1} disabled={fileBusy}
        onClick={()=> { selectMethod(value); }} onKeyDown={e=>{
          let next
          switch(e.key){
            case 'Home': next=0;break
            case 'End': next=contractMethods.length-1;break
            case 'ArrowLeft': next=(index+contractMethods.length-1)%contractMethods.length;break
            case 'ArrowRight': next=(index+1)%contractMethods.length;break
            default:return
          }
          e.preventDefault()
          selectMethod(contractMethods[next].value)
          document.getElementById(tabsId+'-tab-'+contractMethods[next].value)?.focus()
        }}><Icon size={18} aria-hidden="true"/>{label}</button>)}
    </div>
    {contractMethods.map(({value})=><div key={value} role="tabpanel" id={tabsId+'-panel-'+value} aria-labelledby={tabsId+'-tab-'+value} hidden={method!==value}>
      {method===value&&<>
        {method==='file'&&<>
          <RequisitesFile pendingPhoto={pendingPhoto} onReading={onReading} disabled={fileBusy} name={input.fileSource?.name ?? file?.name}
            onRemove={()=> { update({attachment:undefined,fileSource:undefined,fileFields:undefined,inn:'',companyName:'',rightsHolder:undefined}); }}
            onAttach={attachment=> { update({attachment}); }}
            onImport={async (info,fileSource,attachment,signal)=>{
              const company=info.details.legalName?.trim().slice(0,80)??''
              const inn=info.inn
              flushSync(()=> { update({attachment,fileSource,fileFields:info.details,inn,companyName:company,confirmedInn:undefined,
                fields:input.inn===inn?input.fields:undefined,...resetRightsHolderFor(inn)}); })
              if(innError(inn)||partnerFieldError('legalName',company,inn,true))return
              const draftVersion=await beforeGenerate()
              signal?.throwIfAborted()
              await savePartnerCompany(session,{inn,company,addr:info.details.legalAddress?.slice(0,200)??''},{draftId:id,draftVersion},signal)
              signal?.throwIfAborted()
              update({confirmedInn:inn,editing:false})
            }}/>
        </>}
        {method==='manual'&&<Requisites onSubmitCampaign={onSubmitCampaign} onSubmitError={onSubmitError} pendingPhoto={pendingPhoto} id={id} record={null} initial={manual.fields}
          manualInn={{value:manual.inn,change:inn=>{
            const fields={...manual.fields}
            if(!innError(inn) && inn.length===10 && entrepreneurRegimes.some(([code])=>code===fields.taxSystem))delete fields.taxSystem
            update({manual:{inn,fields},confirmedInn:undefined,...resetRightsHolderFor(inn)})
          }}}
          setDraft={fields=> { update({manual:{...manual,fields:fields??{}}}); }} beforeGenerate={prepareManual}
          fileBusy={fileBusy} onReading={onReading} openDocument={openDocument} onSave={savePrepared}
          editing={false} setEditing={setEditing} setFile={setFile} rightsHolder={input.rightsHolder} setRightsHolder={setRightsHolder}/>}
        {(method==='inn'||(method==='file'&&(input.fileSource||file)))&&<CompanyInnForm
          key={method==='file'?[input.fileSource?.name,input.fileSource?.inn].join('/'):method}
          disabled={fileBusy} onBusy={onReading} session={session} manualEntry={method==='file'} draft={input}
          detectedInn={method==='file'?input.fileSource?.inn:undefined}
          onManualEntry={()=> {
            selectMethod('manual')
            document.getElementById(tabsId+'-tab-manual')?.focus()
          }}
          onDraftChange={({inn,companyName})=> { update({inn,confirmedInn:undefined,...resetRightsHolderFor(inn??''),
            ...(method==='file'&&input.fileSource?{companyName,fileSource:{...input.fileSource,enteredInn:inn}}:{lookupInn:inn})}); }}
          contractDraft={{id,flush:beforeGenerate}} onConfirm={(company,fromLookup)=> { update({inn:company.inn,confirmedInn:company.inn,fields:method==='file'&&input.inn===company.inn?input.fields:undefined,
            ...(method!=='file' && {attachment:undefined,fileSource:undefined,fileFields:undefined}),method:method==='file'?'file':fromLookup?'inn':'manual',editing:false,...resetRightsHolderFor(company.inn)}); }}/>}
      </>}
    </div>)}
  </div>{method==='manual'&&children(manual.fields.legalName?.trim()??'')}</>
  if(useRegistry&&defaults.isLoading)return <p role="status">Загружаем реквизиты…</p>
  const imported=method==='file'?input.fileFields:undefined
  const legalName=imported?.legalName?.slice(0,80)===input.companyName?imported?.legalName:input.companyName||session.profile?.company
  const initial=record?.details??(useRegistry?defaults.data:undefined)??{legalAddress:imported?undefined:session.profile?.addr,...imported,legalName}
  return <>{record&&<p>Реквизиты из сохранённого договора · версия {record.version} от {day(record.createdAt)} · ИНН {record.inn}.
      {' '}<Link to="/app/campaigns/new">Создать кампанию для другой компании</Link></p>}
    {useRegistry&&defaults.isError&&<p role="status">Данные реестра недоступны. Вы можете заполнить поля вручную.</p>}
    <Requisites onSubmitCampaign={onSubmitCampaign} onSubmitError={onSubmitError} pendingPhoto={pendingPhoto} allowAttachment={method==='file'||!!record?.attachmentName||!!file} openDocument={openDocument} onReading={onReading} fileBusy={fileBusy} beforeGenerate={beforeGenerate} key={`${record?.inn ?? input.confirmedInn ?? ''}/${record?.version ?? 0}`} id={id} editing={editing} setEditing={setEditing} file={file} fileSource={input.fileSource} fileFields={input.fileFields} setFile={setFile} overrides={input.fields} setDraft={fields=> { update({fields}); }} initial={initial} record={record}
      changeInn={()=>{setPhoto(undefined);update({confirmedInn:undefined,inn:'',lookupInn:'',companyName:'',fields:undefined,fileFields:undefined,fileSource:undefined,attachment:undefined,editing:false,beforeEdit:undefined,method:'inn',rightsHolder:undefined})}}
      rightsHolder={input.rightsHolder} setRightsHolder={setRightsHolder}
      onSave={savePrepared}/>
    {children((input.fields?.legalName??initial.legalName??'').trim())}</>
}
