import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ContractOperator } from '../shared/campaign-contract.ts'
import { parsePartnerDetails } from '../shared/partner-details.ts'

// Читаем перед выпуском новой версии. Сохранённые договоры от файла не зависят.
export async function readContractOperator():Promise<ContractOperator|null> {
  const { CONTRACT_OPERATOR_FILE, CREDENTIALS_DIRECTORY }=process.env
  const path=CONTRACT_OPERATOR_FILE || (CREDENTIALS_DIRECTORY && join(CREDENTIALS_DIRECTORY,'contract-operator.json'))
  if(!path)return null
  try {
    const data:unknown=JSON.parse(await readFile(path,'utf8'))
    const { signer,signerRole,bank,bik,account,correspondentAccount }=parsePartnerDetails(data,'7713076301')??{}
    if(!signer||!signerRole||!bank||!bik||!account||!correspondentAccount)return null
    return {signer,signerRole,bank,bik,account,correspondentAccount}
  } catch {
    // Не выводим в журнал содержимое файла или ошибку разбора с фрагментом JSON.
    return null
  }
}
