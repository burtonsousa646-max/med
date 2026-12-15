import { Children, Fragment, isValidElement, useId, useLayoutEffect, useRef, useState, type ChangeEventHandler, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import './select.css'

type Props = {
  id?: string
  name?: string
  className?: string
  value: string | number
  required?: boolean
  disabled?: boolean
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
  leadingIcon?: ReactNode
  children: ReactNode
  onChange: ChangeEventHandler<HTMLSelectElement>
}

type Choice = { value: string; label: string; disabled: boolean; group?: string; hint?: string }
type ChoiceGroup = { label?: string; items: ReactNode[] }
type ChoiceProps = { children: ReactNode; value?: string | number; disabled?: boolean; label?: string; 'data-hint'?: string }
function choices(children: ReactNode, group?: string, disabled = false): Choice[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<ChoiceProps>(child)) return []
    if (child.type === Fragment) return choices(child.props.children, group, disabled)
    if (child.type === 'optgroup') return choices(child.props.children, child.props.label, child.props.disabled)
    if (child.type !== 'option') return []
    const label = Children.toArray(child.props.children).filter(item => typeof item === 'string' || typeof item === 'number').join('')
    return [{ label, value: String(child.props.value ?? label), disabled: disabled || !!child.props.disabled, group, hint: child.props['data-hint'] }]
  })
}

export function Select({ id, name, className = '', value, required, disabled, leadingIcon, children, onChange,
  'aria-label': label, 'aria-labelledby': labelledBy, 'aria-describedby': describedBy }: Props) {
  const uid = useId()
  const triggerId = id ?? uid
  const listId = uid + '-list'
  const trigger = useRef<HTMLButtonElement>(null)
  const native = useRef<HTMLSelectElement>(null)
  const list = useRef<HTMLSpanElement>(null)
  const search = useRef({ text: '', time: 0 })
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [invalid, setInvalid] = useState(false)
  const options = choices(children)
  const selected = options.findIndex(item => item.value === String(value))
  const enabled = options.map((_, index) => index).filter(index => !options[index].disabled)
  const current = enabled.includes(active) ? active : enabled[0]
  const showError = !!(invalid && required && !value)

  function expand() {
    search.current.text = ''
    setActive(enabled.includes(selected) ? selected : enabled[0] ?? -1)
    trigger.current?.focus({ preventScroll: true })
    setOpen(true)
  }

  function choose(index: number | undefined) {
    const option = index === undefined ? undefined : options[index]
    if (native.current && !native.current.matches(':disabled') && option && !option.disabled && option.value !== String(value)) {
      native.current.value = option.value
      native.current.dispatchEvent(new Event('change', { bubbles: true }))
      setInvalid(false)
    }
    setOpen(false)
  }

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const { key } = event
    if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey) return
    if (key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      return
    }
    if (key === 'Tab') {
      if (open) choose(current)
      return
    }
    if (['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      event.preventDefault()
      if (!open) expand()
      if (key === 'Home') setActive(enabled[0] ?? -1)
      else if (key === 'End') setActive(enabled.at(-1) ?? -1)
      else if (open && (key === ' ' || key === 'Enter' || (event.altKey && key === 'ArrowUp'))) choose(current)
      else if (open && enabled.length > 0) {
        const next = enabled.indexOf(current) + (key === 'ArrowDown' ? 1 : -1)
        setActive(enabled[Math.max(0, Math.min(next, enabled.length - 1))])
      }
      return
    }
    if (key.length !== 1 || event.altKey || !enabled.length) return
    event.preventDefault()
    if (!open) expand()
    const now = performance.now()
    const letter = key.toLocaleLowerCase('ru')
    const text = now - search.current.time < 700 ? search.current.text + letter : letter
    search.current = { text, time: now }
    const prefix = Array.from(text).every(c => c === letter) ? letter : text
    const start = enabled.indexOf(open ? current : selected) + (prefix.length === 1 ? 1 : 0)
    const ordered = [...enabled.slice(Math.max(start, 0)), ...enabled.slice(0, Math.max(start, 0))]
    const match = ordered.find(index => options[index].label.toLocaleLowerCase('ru').startsWith(prefix))
    if (match !== undefined) setActive(match)
  }

  useLayoutEffect(() => {
    const button = trigger.current
    const popup = list.current
    if (!open || !button || !popup) return
    if (button.matches(':disabled')) { setOpen(false); return }
    popup.showPopover()
    function position() {
      if (!button || !popup) return
      const box = button.getBoundingClientRect()
      const viewport = window.visualViewport
      const x = viewport?.offsetLeft ?? 0, y = viewport?.offsetTop ?? 0
      const right = x + (viewport?.width ?? document.documentElement.clientWidth)
      const bottom = y + (viewport?.height ?? document.documentElement.clientHeight)
      if (!box.height || box.bottom <= y || box.top >= bottom) { setOpen(false); return }
      const gap = 6, edge = 8
      popup.style.maxWidth = String(Math.max(0, right - x - edge * 2)) + 'px'
      popup.style.minWidth = String(Math.min(box.width, right - x - edge * 2)) + 'px'
      const below = bottom - box.bottom - gap - edge
      const above = box.top - y - gap - edge
      const upwards = below < Math.min(popup.scrollHeight + 2, 320) && above > below
      popup.style.maxHeight = String(Math.max(0, Math.min(upwards ? above : below, 320))) + 'px'
      popup.style.left = String(Math.max(x + edge, Math.min(box.left, right - edge - popup.offsetWidth))) + 'px'
      popup.style.top = String((upwards ? box.top - gap - popup.offsetHeight : box.bottom + gap)) + 'px'
    }
    position()
    const outside = (e: PointerEvent) => {
      const path = e.composedPath()
      if (!path.includes(button) && !path.includes(popup) && !Array.from(button.labels).some(label => path.includes(label))) setOpen(false)
    }
    const scroll = (e: Event) => { if (e.target !== popup) position() }
    const observer = new ResizeObserver(position)
    observer.observe(button)
    observer.observe(popup)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', position)
    window.visualViewport?.addEventListener('resize', position)
    window.visualViewport?.addEventListener('scroll', position)
    return () => {
      observer.disconnect()
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', position)
      window.visualViewport?.removeEventListener('resize', position)
      window.visualViewport?.removeEventListener('scroll', position)
    }
  }, [open, disabled])

  useLayoutEffect(() => {
    const popup = list.current
    const item = document.getElementById(listId + '-' + String(current))
    if (!popup || !item) return
    const top = item.previousElementSibling?.classList.contains('bl-select-group-title') ? item.parentElement?.offsetTop ?? item.offsetTop : item.offsetTop
    if (top < popup.scrollTop) popup.scrollTop = top
    else if (item.offsetTop + item.offsetHeight > popup.scrollTop + popup.clientHeight) {
      popup.scrollTop = item.offsetTop + item.offsetHeight - popup.clientHeight
    }
  }, [open, current, listId])

  const field = { name, required, disabled, value, onChange }
  if (typeof HTMLElement === 'undefined' || !('showPopover' in HTMLElement.prototype)) {
    return <select {...field} id={triggerId} className={'bl-select ' + className} aria-label={label} aria-labelledby={labelledBy} aria-describedby={describedBy}>{children}</select>
  }
  const groups: ChoiceGroup[] = []
  if (open) options.forEach((item, index) => {
    const last = groups.at(-1)
    const group: ChoiceGroup = last && last.label === item.group ? last : { label: item.group, items: [] }
    if (group !== last) groups.push(group)
    const id = listId + '-' + String(index)
    group.items.push(<span key={index} id={id} role="option" aria-label={item.label}
      aria-describedby={item.hint ? id + '-hint' : undefined}
      aria-selected={index === selected} aria-disabled={item.disabled || undefined} data-active={index === current || undefined}
      onPointerMove={event => { if (event.pointerType === 'mouse' && !item.disabled) setActive(index) }}
      onClick={() => { if (!item.disabled) choose(index) }}>
      <span>{item.label}{item.hint && <small id={id + '-hint'}>{item.hint}</small>}</span>
      {index === selected && <Check size={16} strokeWidth={2.25} aria-hidden="true"/>}
    </span>)
  })
  return <span className="bl-select-root">
    <button id={triggerId} ref={trigger} type="button" className={'bl-select-trigger ' + className} role="combobox"
      aria-label={label} aria-labelledby={labelledBy} aria-describedby={[describedBy, showError && uid + '-error'].filter(Boolean).join(' ') || undefined}
      aria-expanded={open} aria-haspopup="listbox" aria-controls={open ? listId : undefined}
      aria-activedescendant={open && enabled.length > 0 ? listId + '-' + String(current) : undefined}
      disabled={disabled} aria-required={required} aria-invalid={showError || undefined}
      onClick={() => { if (open) setOpen(false); else expand() }} onKeyDown={keyDown} onBlur={() => { setOpen(false); }}>
      {leadingIcon}<span className="bl-select-value">{options[selected]?.label ?? options[0]?.label}</span>
      <ChevronDown className="bl-select-chevron" size={16} aria-hidden="true"/>
    </button>
    <select {...field} ref={native} hidden tabIndex={-1} aria-hidden="true" onInvalid={event => {
      event.preventDefault()
      setInvalid(true)
      if (!native.current?.form || native.current.form.querySelector('input:invalid, select:invalid, textarea:invalid') === native.current) trigger.current?.focus()
    }}>{children}</select>
    {showError && <span className="bl-select-error" id={uid + '-error'}>Выберите значение из списка</span>}
    {open && <span ref={list} id={listId} popover="manual" className="bl-select-listbox" role="listbox"
      aria-label={label} aria-labelledby={labelledBy ?? (!label ? triggerId : undefined)}
      onMouseDown={event => { event.preventDefault(); }} onClick={event => { event.preventDefault(); }}>
      {groups.map(({ label: group, items }, index) => group
        ? <span key={index} role="group" aria-label={group}>
          <span className="bl-select-group-title" aria-hidden="true">{group}</span>
          {items}
        </span>
        : <Fragment key={index}>{items}</Fragment>)}
    </span>}
  </span>
}
