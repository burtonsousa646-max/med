import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ContractOperator } from '../shared/campaign-contract.ts'
import { parseContractOperator } from '../shared/contract-operator.ts'
import type { components } from '../src/api.gen.ts'
import { db } from './db.ts'

type Status = components['schemas']['ContractOperatorStatus']

function fromJson(text: string) {
  try {
    const parsed = parseContractOperator(JSON.parse(text))
    return 'operator' in parsed ? parsed.operator : null
  } catch {
    // Ошибка разбора может содержать значения из файла.
    return null
  }
}

async function previousFile() {
  const { CONTRACT_OPERATOR_FILE, CREDENTIALS_DIRECTORY } = process.env
  const path = CONTRACT_OPERATOR_FILE || (CREDENTIALS_DIRECTORY && join(CREDENTIALS_DIRECTORY, 'contract-operator.json'))
  if (!path) return null
  try {
    return fromJson(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

export async function readContractOperator(): Promise<{ status: Status; operator: ContractOperator | null }> {
  const row = db.prepare('select details,version,updated_at from contract_operator where id=1').get()
  if (row) {
    const operator = fromJson(String(row.details))
    return { operator, status: { source: operator ? 'upload' : 'invalid', version: Number(row.version), updatedAt: Number(row.updated_at) } }
  }
  const operator = await previousFile()
  return { operator, status: { source: operator ? 'file' : 'empty', version: 0, updatedAt: null } }
}

export function saveContractOperator(operator: ContractOperator, version: number, employee: string, updatedAt: number): Status | null {
  db.exec('begin immediate')
  try {
    const current = db.prepare('select version from contract_operator where id=1').get()
    if ((current?.version ?? 0) !== version) {
      db.exec('rollback')
      return null
    }
    const next = version + 1
    db.prepare(`insert into contract_operator (id,details,version,updated_at) values (1,?,?,?)
      on conflict(id) do update set details=excluded.details, version=excluded.version, updated_at=excluded.updated_at`)
      .run(JSON.stringify(operator), next, updatedAt)
    db.prepare('insert into contract_operator_events (version,employee,updated_at) values (?,?,?)').run(next, employee, updatedAt)
    db.exec('commit')
    return { source: 'upload', version: next, updatedAt }
  } catch (error) {
    db.exec('rollback')
    throw error
  }
}
