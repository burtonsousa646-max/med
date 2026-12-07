import { useState } from 'react'

export function useAuthForm() {
  const [email, setEmail] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')

  function handleCodeRequested(address: string) {
    setEmail(address)
    setStep('code')
  }

  function handleChangeEmail() {
    setStep('email')
  }

  return {
    email,
    isEmailStep: step === 'email',
    handleCodeRequested,
    handleChangeEmail,
  }
}
