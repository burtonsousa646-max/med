export interface EmailFormProps {
  email: string
  onCodeRequested: (email: string) => void
}

export interface EmailFormState {
  email: string
  touched: boolean
  busy: boolean
  error: string
}
