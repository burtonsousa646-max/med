/** Переменные окружения без изменения исходного объекта. */
export type Env = Readonly<Record<string, string | undefined>>

/** Проверенная конфигурация API Gateway. */
export type GatewayConfig = ReturnType<typeof import('./config.ts').readGatewayConfig>

/** Проверенная конфигурация сервиса подсказок. */
export type SuggestionConfig = ReturnType<typeof import('./config.ts').readSuggestionConfig>

/** Проверенные настройки подсказок Gateway. */
export type GatewaySuggestionConfig = NonNullable<GatewayConfig['suggestions']>

/** Настройки собственной базы и шифрования кодов входа. */
export type AuthConfig = ReturnType<typeof import('./config.ts').readAuthConfig>

/** Проверенные параметры сервиса партнёров. */
export type PartnersConfig = ReturnType<typeof import('./config.ts').readPartnersConfig>

/** Настройки хранилища и транспортов Launcher. */
export type CampaignLauncherConfig = ReturnType<
  typeof import('./config.ts').readCampaignLauncherConfig
>

/** Настройки Offers и необязательного порта чтения кабинета. */
export type OffersConfig = ReturnType<typeof import('./config.ts').readOffersConfig>
