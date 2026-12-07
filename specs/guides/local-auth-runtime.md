# Локальный запуск входа в кабинет

Для просмотра используются host на `127.0.0.1:5200` и preview remote на `127.0.0.1:5202`. Host проксирует `/partners_app_auth/` в remote и `/api` в Gateway на `127.0.0.1:3001`. Порт `3000` не требуется.

## Настройки

Шаблоны находятся в `deploy/local/*.env.example`. Рабочие файлы — в `var/local-services/`: `host.env`, `gateway.env`, `auth.env`, `notifications.env`. Каталог `var/` игнорируется Git; ключи, сертификаты и рабочие env-файлы в коммиты не включаются. При первом копировании шаблонов задайте файлам права `600`, каталогу — `700`. Существующие рабочие файлы не перезаписывайте.

Для Gateway сгенерируйте независимые `AUTH_RATE_HMAC_SECRET`, `AUTH_VISITOR_COOKIE_SECRET` и `SUGGESTION_RATE_HMAC_SECRET` командой `openssl rand -hex 32`. Такой же командой сформируйте `AUTH_CODE_KEY` для Auth. Секреты сохраняйте между перезапусками: их смена меняет возможность чтения кодов и политику ограничителя.

`NOTIFICATIONS_HMAC_KEYS` содержит JSON вида `{"v1":"<64 шестнадцатеричных символа>"}`; `NOTIFICATIONS_HMAC_CURRENT` должен указывать на эту версию. Для Unleash шаблоны используют локальный backend-токен из `deploy/.env.example`.

В путях сертификатов замените `/absolute/path/to/var/local-services` абсолютным путём своего каталога. При просмотре через внешний прокси добавьте его origin в `AUTH_TRUSTED_ORIGINS`, а домен без схемы и пути — в `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` файла `host.env`. Эти адреса не фиксируются в исходном коде. Gateway доверяет локальному прокси по `127.0.0.1/32`.

## Зависимости сервисов

Нужны PostgreSQL, Unleash и Redis из `deploy/docker-compose.yml`. Локальные настройки рассчитаны на PostgreSQL `127.0.0.1:5433`, отдельные базы `med_local_auth` и `med_local_notifications`, Unleash `127.0.0.1:4242`, Redis подсказок `127.0.0.1:6380` и выделенный Redis допуска Auth `127.0.0.1:6383`. Для другого окружения измените env-файлы.

Для нового окружения скопируйте `deploy/.env.example` в `deploy/.env`, заполните локальные значения и выполните `pnpm env:up`. Если зависимости уже запущены, повторно создавать контейнеры не нужно. После старта Unleash команда `pnpm env:flags` заводит флаги из реестра.

Базы можно создать без удаления существующих данных:

```sh
docker exec platform-postgres-1 psql -U platform -d platform -c 'CREATE DATABASE med_local_auth;'
docker exec platform-postgres-1 psql -U platform -d platform -c 'CREATE DATABASE med_local_notifications;'
```

Для отдельного Redis допуска используйте уже имеющийся образ и свободный локальный порт:

```sh
docker run -d --name med-local-auth-rate \
  --publish 127.0.0.1:6383:6379 \
  redis:8-alpine redis-server \
  --appendonly yes --appendfsync always --maxmemory-policy noeviction
```

При повторном запуске достаточно `docker start med-local-auth-rate`. Не очищайте данные ограничителя для обхода лимитов. После первой инициализации или потери его состояния действует двухчасовой запрет отправки писем по ADR 0009; успешный healthcheck не отменяет эту политику.

Для локального SMTP следуйте [инструкции Haraka](notifications-smtp.md). В `notifications.env` укажите его пароль и путь к скопированному сертификату. Исходящая доставка отключена: письма остаются в очереди Haraka. Используйте синтетические адреса `example.test`.

## Сертификаты mTLS

В отдельном каталоге `var/local-services` создайте локальный CA, серверный сертификат Notifications и клиентский сертификат Auth:

```sh
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj '/CN=med-local-ca' -keyout ca.key -out ca.pem
openssl req -newkey rsa:2048 -nodes -subj '/CN=localhost' -keyout notifications.key -out notifications.csr
printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' > server.ext
openssl x509 -req -in notifications.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 30 -extfile server.ext -out notifications.pem
openssl req -newkey rsa:2048 -nodes -subj '/CN=auth-service' -keyout auth.key -out auth.csr
printf 'extendedKeyUsage=clientAuth\n' > client.ext
openssl x509 -req -in auth.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 30 -extfile client.ext -out auth.pem
chmod 600 *.key
openssl x509 -in auth.pem -outform DER | openssl dgst -sha256
```

Результат последней команды без префикса — ключ в JSON `NOTIFICATIONS_CLIENT_CERTIFICATES`: `{"<SHA-256 сертификата Auth>":"auth-service"}`. Один CA используется сервером и клиентом; приватные ключи различаются. После замены сертификатов обновите отпечаток и перезапустите сервисы.

## Сборка и запуск

Требования: Node и pnpm версий из корневого `package.json`, Docker и OpenSSL. После `pnpm install` соберите процессы:

```sh
pnpm --filter '@platform/api-gateway...' --filter '@platform/auth-service...' --filter '@platform/notifications-service...' --if-present build
pnpm --filter @partners-app/auth-module build
```

Примените миграции отдельно к двум локальным базам, передав соответствующие env-файлы (команды из корня репозитория):

```sh
node --env-file=var/local-services/auth.env server/apps/auth-service/node_modules/prisma/build/index.js migrate deploy --config server/apps/auth-service/prisma.config.ts
node --env-file=var/local-services/notifications.env server/apps/notifications-service/node_modules/prisma/build/index.js migrate deploy --config server/apps/notifications-service/prisma.config.ts
```

Каждая команда запускается в отдельном терминале и остаётся в foreground. Остановка — `Ctrl+C`:

```sh
bash deploy/local/start.sh notifications
bash deploy/local/start.sh auth
bash deploy/local/start.sh gateway
bash deploy/local/start.sh remote
bash deploy/local/start.sh host
```

Откройте `http://127.0.0.1:5200/app/auth` либо проброшенный адрес с тем же путём. Готовность сервисов проверяется по `/health/ready`: Gateway на `3001`, Auth на `3003`, Notifications на `3007`. gRPC-порты — `50050` (health Gateway), `50053` (Auth), `50057` (Notifications).

Успешное подтверждение кода дополнительно требует Partners Service на адресе из `AUTH_PARTNERS_GRPC_TARGET` и `GATEWAY_PARTNERS_GRPC_TARGET` (по умолчанию `127.0.0.1:50054`); этот сервис в данный набор запуска не входит. Код и сессия в интерфейсе не подменяются.
