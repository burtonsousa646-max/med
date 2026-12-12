import { useEffect, useId, useRef, useState, type Ref } from 'react'
import { LoaderCircle, MapPin } from 'lucide-react'
import { client } from '../api'
import { partnerDemo } from './mvp-demo'
import './offer-address.css'

const searching = 'Ищем адрес…'

type Props = {
  id: string
  inputRef: Ref<HTMLInputElement>
  index: number
  address: string
  errorId?: string
  onChange: (address: string) => void
}

export function OfferAddressInput({id, inputRef, index, address, errorId, onChange}: Props) {
  const listId = useId()
  const list = useRef<HTMLUListElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState(false)
  const [choices, setChoices] = useState<string[]>([])
  const [selected, setSelected] = useState(-1)
  const [message, setMessage] = useState('')
  const search = editing && !partnerDemo ? address : ''
  const open = choices.length > 0

  function reset(typing = false) {
    setEditing(typing)
    setChoices([])
    setSelected(-1)
    setMessage('')
  }
  function choose(value: string) {
    reset()
    if (address !== value) onChange(value)
  }

  useEffect(() => {
    if (!editing) return
    // Закрываем список после нажатия. При закрытии на blur кнопка под ним сдвинулась бы до click.
    const outside = (event: MouseEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) reset()
    }
    const hide = () => { reset(); }
    document.addEventListener('click', outside, true)
    window.addEventListener('blur', hide)
    return () => {
      document.removeEventListener('click', outside, true)
      window.removeEventListener('blur', hide)
    }
  }, [editing])

  useEffect(() => {
    const query = search.trim()
    if (query.length < 3) return
    const controller = new AbortController()
    async function suggest() {
      setMessage(searching)
      try {
        const {data} = await client.POST('/autocomplete/address', {
          body: {query}, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
        })
        if (controller.signal.aborted) return
        if (!Array.isArray(data?.addresses)) throw new Error()
        setChoices(data.addresses)
        setMessage(data.addresses.length ? '' : 'Адрес не найден. Уточните его или введите вручную.')
      } catch {
        if (!controller.signal.aborted) setMessage('Подсказки недоступны. Введите адрес вручную.')
      }
    }
    const timer = setTimeout(() => void suggest(), 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [search])

  useEffect(() => {
    if (selected >= 0) list.current?.children[selected]?.scrollIntoView({block: 'nearest'})
  }, [selected])

  return <div ref={root} className="offer-address">
    <input className="bl-input" id={id} ref={inputRef} value={address} maxLength={200}
      aria-label={'Адрес точки '+String(index+1)} aria-invalid={!!errorId} aria-describedby={errorId}
      placeholder="Город, улица, дом" autoComplete="off" role="combobox" aria-autocomplete="list"
      aria-busy={message === searching} aria-expanded={open} aria-controls={open ? listId : undefined}
      aria-activedescendant={selected >= 0 ? listId+'-'+String(selected) : undefined}
      onChange={event => {
        reset(true)
        onChange(event.target.value)
      }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Tab') reset()
        else if (event.key === 'Escape' && editing) {
          event.preventDefault()
          event.stopPropagation()
          reset()
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          if (!open && (partnerDemo || address.trim().length < 3)) return
          event.preventDefault()
          if (!open) setEditing(true)
          else if (event.key === 'ArrowDown') setSelected((selected+1) % choices.length)
          else setSelected(selected <= 0 ? choices.length-1 : selected-1)
        } else if (event.key === 'Enter' && open && selected >= 0) {
          event.preventDefault()
          choose(choices[selected])
        }
      }}/>
    {message === searching && <LoaderCircle aria-hidden="true" size={18} className="offer-address-loader"/>}
    <span role="status" className={message && message !== searching ? 'bl-caption offer-address-message' : 'mvp-sr-only'}>
      {open ? 'Вариантов адреса — '+String(choices.length)+'. Выберите стрелками и нажмите Enter.' : message}
    </span>
    {open && <ul className="offer-address-list" ref={list} id={listId} role="listbox" aria-label="Подсказки адреса">
      {choices.map((value, i) => <li role="option" aria-selected={selected === i} id={listId+'-'+String(i)} key={value}
        onMouseDown={event => { event.preventDefault(); }} onClick={() => { choose(value); }}>
        <MapPin size={16} aria-hidden="true"/>{value}
      </li>)}
    </ul>}
  </div>
}
