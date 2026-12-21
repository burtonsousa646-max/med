import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { Select } from '../ui'
import { queryClient } from '../api'
import { mvpRequest, useMvpSession } from './MvpSession'
import './sales-cabinet.css'

export function useSalesUpdate(path:'team'|'assign') {
  const {email} = useMvpSession()
  return useMutation({
    mutationFn:(body:object)=>mvpRequest('/sales/'+path,body,email),
    onSuccess:()=>queryClient.invalidateQueries({queryKey:['sales']}),
  })
}

type Option = {value:string; label:string}
export function EditField({label,current,options,save,disabled}:{
  label:string; current:string; options:Option[]; save:(value:string)=>void; disabled:boolean
}) {
  const [next,setNext] = useState(current)
  return <div className="sales-edit">
    <Select className="crm-filter-select" aria-label={label} value={next} disabled={disabled} onChange={event=>{setNext(event.target.value)}}>
      {options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
    </Select>
    {current!==next && <button className="bl-btn bl-btn--s bl-btn--primary" disabled={disabled}
      type="button" aria-label={'Сохранить · '+label} onClick={()=>{save(next)}}><Check size={16}/>Сохранить</button>}
  </div>
}
