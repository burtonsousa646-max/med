import { createContext, useContext, useLayoutEffect, type RefObject } from 'react'
import { useLocation } from 'react-router'

export const StaffLeaveMessage=createContext<RefObject<string>|null>(null)

export function useUnsavedChanges(changed:boolean,message='Выйти из редактора? Несохранённые правки доступны в этой вкладке до перезагрузки.') {
  const pending=useContext(StaffLeaveMessage)
  const {pathname,search,key}=useLocation()
  useLayoutEffect(()=>{
    if(!changed)return
    if(pending)pending.current=message
    const confirmLeave=()=>window.confirm(message)
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault()}
    // BrowserRouter записывает индекс каждой страницы в историю. При отмене
    // перехода вернёмся на текущую запись до того, как роутер сменит экран.
    const indexOf=(state:unknown)=>state && typeof state==='object' && 'idx' in state ? state.idx : undefined
    const currentIndex=indexOf(window.history.state)
    const confirmHistory=(event:PopStateEvent)=>{
      const nextIndex=indexOf(event.state)
      if(typeof currentIndex!=='number' || typeof nextIndex!=='number' || currentIndex===nextIndex)return
      if(window.location.pathname===pathname && window.location.search===search)return
      if(!confirmLeave()){
        event.stopImmediatePropagation()
        window.history.go(currentIndex-nextIndex)
      }
    }

    window.addEventListener('beforeunload',warn)
    window.addEventListener('popstate',confirmHistory,true)
    return ()=>{
      window.removeEventListener('beforeunload',warn)
      window.removeEventListener('popstate',confirmHistory,true)
      if(pending)pending.current=''
    }
  },[pending,changed,pathname,search,key,message])
}
