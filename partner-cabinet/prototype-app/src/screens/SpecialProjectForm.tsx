import { useLayoutEffect, useRef, useState, type SubmitEvent } from 'react'
import { Button } from '@carnica/ui-kit'
import { IconCloseRoundStroked } from '@carnica/graphics'
import { analytics } from '../analytics'
import { client } from '../api'
import './special-project-form.css'

export default function SpecialProjectForm() {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const companyInput = useRef<HTMLInputElement>(null)
  const successHeading = useRef<HTMLHeadingElement>(null)
  const lastRequest = useRef<{ id: string; fields: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')

  useLayoutEffect(() => {
    if (sentTo && dialog.current?.open) successHeading.current?.focus()
  }, [sentTo])

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const text = (key: string) => {
      const entry = data.get(key)
      return typeof entry === 'string' ? entry.trim() : ''
    }
    const company = text('company')
    const email = text('email')
    const brief = text('brief')
    const fields = JSON.stringify([company, email, brief])
    if (lastRequest.current?.fields !== fields) lastRequest.current = { id: crypto.randomUUID(), fields }
    const requestId = lastRequest.current.id
    setError('')
    setSending(true)
    analytics.event('mvp_special_attempt')
    try {
      const { data: receipt, error: failure } = await client.POST('/v6/special-project-requests', {
        body: { requestId, company, email, brief, consent: true },
        signal: AbortSignal.timeout(15000),
      })
      if (receipt?.status !== 'accepted' || !receipt.id) {
        analytics.event('mvp_special_error')
        setError(failure?.message || 'Не удалось отправить заявку. Попробуйте ещё раз.')
        return
      }
      analytics.event('mvp_special_submitted')
      form.reset()
      lastRequest.current = null
      setSentTo(email)
    } catch {
      analytics.event('mvp_special_error')
      setError('Не удалось получить подтверждение. Проверьте соединение и отправьте заявку ещё раз.')
    } finally {
      setSending(false)
    }
  }

  function open() {
    dialog.current?.showModal()
    analytics.event('mvp_special_open')
    if (sentTo) successHeading.current?.focus()
    else companyInput.current?.focus()
  }

  return <>
    <Button className="cv6-launch-button" ref={trigger} type="button" aria-haspopup="dialog" aria-controls="cv6-project-dialog" size="l" view="secondary" onClick={open}>
      Обсудить спецпроект
    </Button>
    <dialog id="cv6-project-dialog" ref={dialog} className="cv6-project ym-hide-content" aria-label="Обсудить спецпроект"
      onClose={() => {
        setSentTo('')
        trigger.current?.focus({ preventScroll: true })
      }}>
      <Button className="cv6-project__close" type="button" view="secondary" size="m" onlyIcon iconLeft={IconCloseRoundStroked}
        aria-label="Закрыть" onClick={() => dialog.current?.close()} />
      {sentTo ? <div className="cv6-project__confirmation">
        <h3 ref={successHeading} tabIndex={-1}>Заявка принята</h3>
        <p>Напишем на <strong>{sentTo}</strong>, чтобы обсудить ваш спецпроект.</p>
        <Button type="button" view="primary" size="m" onClick={() => dialog.current?.close()}>Готово</Button>
      </div> : <>
        <header className="cv6-project__intro">
          <h3>Обсудить спецпроект</h3>
          <p>Ответим на вашу почту.</p>
        </header>
        <form className="cv6-project__form" onSubmit={event => void submit(event)} aria-busy={sending}>
          <fieldset disabled={sending}>
            <label className="cv6-project__field">Название компании
              <input className="ym-disable-keys" ref={companyInput} name="company" autoComplete="organization" required maxLength={160} pattern=".*\S.*" />
            </label>
            <label className="cv6-project__field">Электронная почта
              <input className="ym-disable-keys" name="email" type="email" autoComplete="email" required maxLength={254} />
            </label>
            <label className="cv6-project__field">
              <span>Задача проекта <small>необязательно</small></span>
              <textarea className="ym-disable-keys" name="brief" rows={2} maxLength={2000} placeholder="Что вы хотите продвинуть?" />
            </label>
            <label className="cv6-project__consent">
              <input className="ym-disable-keys" name="consent" type="checkbox" required />
              <span>Соглашаюсь на <a href="https://static.beeline.ru/upload/images/Documents/politica.html" target="_blank" rel="noopener noreferrer">обработку персональных данных</a> для ответа на заявку.</span>
            </label>
          </fieldset>
          {error && <p className="cv6-project__error" role="alert">{error}</p>}
          <Button type="submit" view="primary" size="m" disabled={sending}>{sending ? 'Отправляем…' : 'Отправить заявку'}</Button>
        </form>
      </>}
    </dialog>
  </>
}
