import type { Type } from '@nestjs/common'
import type { sectionFlags } from '../auth/feature-flags.ts'

/** Операция из OpenAPI с параметрами доступа и ограничений. */
export interface Operation {
  operationId: string
  security?: unknown
  'x-suggestion-rate-limit'?: boolean
  [key: string]: unknown
}

/** Описание приложения и его операций из контракта OpenAPI. */
export interface ApiDocument {
  openapi: string
  info: { title: string; version: string }
  servers: { url: string }[]
  paths: Record<string, Record<string, Operation>>
  components?: { schemas?: Record<string, { properties?: Record<string, unknown> }> }
}

/** Допуск к разделу и дополнительные права конкретной операции. */
export interface SectionOperationAccess {
  section: string
  sectionPermission: string
  actionPermissions?: readonly string[]
  flag?: (typeof sectionFlags)[number]
}

export type OperationAccess = 'public' | 'session' | 'refresh' | SectionOperationAccess

/** Связывает операцию контракта с обработчиком Gateway. */
export interface OperationBinding {
  access: OperationAccess
  rateLimit?: boolean
  userActivity?: boolean
  operationId: string
  method: string
  path: string
  controller: Type
  handler: string
}

/** Определяет приложение, его префикс, контракт и обработчики. */
export interface AppDefinition {
  id: string
  documentFile: string
  prefix?: string
  operations: readonly OperationBinding[]
}

/** Содержит найденную операцию и её параметры маршрута. */
export interface ResolvedOperation {
  appId: string
  operation: Operation
  binding: OperationBinding
  route: string
}
