export interface CodeFormProps {
  email: string
  onChangeEmail: () => void
}

export interface CodeFormState {
  code: string
  busy: boolean
  error: string
  resent: boolean
}
