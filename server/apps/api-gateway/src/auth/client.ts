import {
  credentials,
  makeGenericClientConstructor,
  type CallOptions,
  type Client,
  type ClientUnaryCall,
  type Metadata,
  type ServiceDefinition,
  type ServiceError,
} from '@grpc/grpc-js'
import { loadSync } from '@grpc/proto-loader'
import { PROTO_LOADER_OPTIONS, protoPath } from '@platform/contracts'
import type {
  RequestEmailCodeRequest,
  RequestEmailCodeResponse,
  VerifyEmailCodeRequest,
  VerifyEmailCodeResponse,
  ValidateSessionRequest,
  ValidateSessionResponse,
  RefreshSessionRequest,
  RefreshSessionResponse,
  RevokeSessionRequest,
  RevokeSessionResponse,
} from '@platform/contracts/auth/v1/auth'
import { GrpcCallExecutor, type RequestScope } from '../grpc'

type Unary<I, O> = (
  request: I,
  metadata: Metadata,
  options: CallOptions,
  callback: (error: ServiceError | null, result?: O) => void,
) => ClientUnaryCall
interface NativeAuth extends Client {
  requestEmailCode: Unary<RequestEmailCodeRequest, RequestEmailCodeResponse>
  verifyEmailCode: Unary<VerifyEmailCodeRequest, VerifyEmailCodeResponse>
  validateSession: Unary<ValidateSessionRequest, ValidateSessionResponse>
  refreshSession: Unary<RefreshSessionRequest, RefreshSessionResponse>
  revokeSession: Unary<RevokeSessionRequest, RevokeSessionResponse>
}

/** Клиент Auth использует общий бюджет запроса и не повторяет команды автоматически. */
export class AuthGrpcClient {
  private readonly client: NativeAuth
  private readonly executor: GrpcCallExecutor
  constructor(target: string, timeoutMs: number) {
    const definition = loadSync(protoPath('auth/v1/auth.proto'), {
      ...PROTO_LOADER_OPTIONS,
      includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs],
    })
    const service = definition['platform.auth.v1.AuthService'] as ServiceDefinition
    const Constructor = makeGenericClientConstructor(service, 'AuthService') as unknown as new (
      address: string,
      creds: ReturnType<typeof credentials.createInsecure>,
      options: object,
    ) => NativeAuth
    this.client = new Constructor(target, credentials.createInsecure(), {
      'grpc.enable_retries': 0,
    })
    this.executor = new GrpcCallExecutor(timeoutMs)
  }
  requestEmailCode(request: RequestEmailCodeRequest, scope: RequestScope) {
    return this.executor.execute<RequestEmailCodeResponse>(
      (metadata, deadline, callback) =>
        this.client.requestEmailCode(request, metadata, { deadline }, callback),
      scope,
    )
  }
  verifyEmailCode(request: VerifyEmailCodeRequest, scope: RequestScope) {
    return this.executor.execute<VerifyEmailCodeResponse>(
      (metadata, deadline, callback) =>
        this.client.verifyEmailCode(request, metadata, { deadline }, callback),
      scope,
    )
  }
  validateSession(request: ValidateSessionRequest, scope: RequestScope) {
    return this.executor.execute<ValidateSessionResponse>(
      (metadata, deadline, callback) =>
        this.client.validateSession(request, metadata, { deadline }, callback),
      scope,
    )
  }
  refreshSession(request: RefreshSessionRequest, scope: RequestScope) {
    return this.executor.execute<RefreshSessionResponse>(
      (metadata, deadline, callback) =>
        this.client.refreshSession(request, metadata, { deadline }, callback),
      scope,
    )
  }
  revokeSession(request: RevokeSessionRequest, scope: RequestScope) {
    return this.executor.execute<RevokeSessionResponse>(
      (metadata, deadline, callback) =>
        this.client.revokeSession(request, metadata, { deadline }, callback),
      scope,
    )
  }
  close(): void {
    this.client.close()
  }
}
