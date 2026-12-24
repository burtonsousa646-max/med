import type { ContractOperator } from './campaign-contract.ts'
import { isRecord } from './json-data.ts'
import { partnerFieldError, partnerFields } from './partner-details.ts'

export const operatorFileLimit = 8 * 1024
export const operatorFields = ['signer', 'signerRole', 'bank', 'bik', 'account', 'correspondentAccount'] as const

// Одна проверка для предпросмотра, API и чтения сохранённых реквизитов.
export function parseContractOperator(value: unknown): { operator: ContractOperator } | { error: string } {
  if (!isRecord(value) || Object.keys(value).length !== operatorFields.length) {
    return { error: 'В файле должно быть ровно шесть полей. Сверьте его с шаблоном.' }
  }
  const operator = {} as ContractOperator
  for (const key of operatorFields) {
    const field = partnerFields[key], raw = value[key]
    if (typeof raw !== 'string') return { error: 'Укажите поле «' + field.label + '» строкой.' }
    const error = partnerFieldError(key, raw, '7713076301', true)
    if (error) return { error: 'Поле «' + field.label + '». ' + error }
    if (!('digits' in field) && (!/[а-яёa-z]/iu.test(raw) || /[\p{C}\p{Zl}\p{Zp}\uFFFD]/u.test(raw))) {
      return { error: 'Проверьте текст в поле «' + field.label + '».' }
    }
    operator[key] = raw.trim()
  }
  return { operator }
}
