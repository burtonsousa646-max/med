# Кабинет партнёра

Здесь находится самостоятельная сборка кабинета, витрины и локального API. У неё свой файл зависимостей и своя версия Node.js. Установка и сборка из корня репозитория не запускают этот пакет.

## Как запустить локально

Используйте Node.js 22.18 или новее в ветке 22 и pnpm. Версия pnpm указана в `partner-cabinet/package.json`. Из корня репозитория выполните команды ниже.

```sh
cd partner-cabinet
pnpm install --frozen-lockfile
cd prototype-app
pnpm run build
node scripts/preview-platform.mjs
```

Откройте [кабинет](http://127.0.0.1:5184/app/) и войдите как `partner@example.test` или `staff@example.test`. Для получения кода нажмите «Открыть тестовую почту». Письма остаются на компьютере. При первом запуске сервер создаёт временную базу SQLite. Чтобы повторно открыть ту же базу, укажите её каталог в `LOCAL_PREVIEW_DIRECTORY` при каждом запуске.

Для [проверки продаж](../specs/features/016-sales-managers/test-plan.md) откройте [кабинет продаж](http://127.0.0.1:5184/app/sales) в разных профилях браузера. Только в локальном режиме адреса `preview-manager@beeline.ru`, `preview-lead@beeline.ru` и `admin@example.test` получают коды в тестовую почту. Войдите по первым двум адресам. Затем администратор в разделе «Сотрудники» выбирает для второго сотрудника роль «Руководитель» и нажимает «Сохранить». Руководитель меняет филиалы в том же разделе. Для проверки ссылки менеджера используйте новый аккаунт партнёра в чистой базе.

Для подсказок DaData задайте `DADATA_API_KEY` в локальном файле `prototype-app/.env.autocomplete`. Для генерации изображений настройте BeePartners по [инструкции приложения](prototype-app/README.md). Рабочие ключи и базы в репозиторий не входят.

## Проверки

Для ESLint установите зависимости обоих проектов. В корне репозитория используйте Node.js 26 из `.nvmrc`. Перед первой проверкой соберите общие серверные пакеты. ESLint читает их объявления типов из `dist/`.

```sh
pnpm install --frozen-lockfile
pnpm -r --filter './server/shared/*' run build
pnpm lint
```

Команда `pnpm lint` проверяет и кабинет, если его зависимости установлены по инструкции выше. Конфигурация в `partner-cabinet/eslint.config.mjs` наследует правила платформы, добавляет окружение браузера для клиентских скриптов и тестов Playwright. Внешние библиотеки Leaflet и StageShow поставляются с лицензиями и не проверяются линтером. TypeScript проверяет StageShow вместе с приложением.

Для локальной диагностики событий задайте `VITE_METRIKA_DEBUG=true`. В этой сборке события доступны через `window.addEventListener('metrika-debug', event => console.info(event.detail))` в консоли браузера.

Выполните из `partner-cabinet/prototype-app/`. Браузерные тесты используют Chromium. Для установленного Chrome можно задать путь в `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

```sh
pnpm exec tsc --noEmit -p scripts/tsconfig.json
pnpm test
pnpm run test:mvp-browser
pnpm run test:sales
pnpm run test:partner-demo
pnpm exec node --test scripts/cabinet-dashboard.e2e.mjs
```

[Сценарий создания кампании](../specs/features/015-partner-campaign-cj/brief.md) описывает шаги «Предложение» и «Оформление», повторное использование реквизитов и подписание договора. Точки входа и маршруты пакета изолированы от приложений в корне репозитория. Подключение к рабочему окружению и выкладка выполняются отдельно.
