/** Причины отказа в операции над профилем, доступные прикладному слою. */
export class ProfileError extends Error {
  constructor(
    readonly reason:
      | 'invalid_input'
      | 'registration_conflict'
      | 'not_found'
      | 'invitation_required'
      | 'invitation_conflict'
      | 'branch_conflict'
      | 'point_conflict'
      | 'forbidden',
  ) {
    super(reason)
  }
}

// Проверяем только форму UUID, чтобы принимать идентификаторы разных версий.
const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

/** Принимает UUID в канонической текстовой форме независимо от регистра. */
export function checkedId(value: string): string {
  const valid = uuidPattern.test(value)
  if (!valid) {
    throw new ProfileError('invalid_input')
  }
  return value.toLowerCase()
}

/** Приводит подтверждённый Auth адрес к форме, используемой при повторе регистрации. */
export function registrationEmail(value: string): string {
  if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value)) {
    throw new ProfileError('invalid_input')
  }
  return value.toLowerCase()
}
