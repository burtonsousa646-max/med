-- Базы локального окружения. Выполняется один раз — при первом создании тома postgres-data.
-- Новый сервис: добавить сюда строку CREATE DATABASE <name>_service; и пересоздать том
-- (pnpm env:down && docker volume rm platform_postgres-data && pnpm env:up) или создать базу вручную.

CREATE DATABASE unleash;

-- Базы Offers Service для локальной работы и интеграционных тестов.
CREATE DATABASE offers_service;
CREATE DATABASE offers_service_test;

-- Раздельные базы Campaign Launcher для локальной работы и интеграционных тестов.
CREATE DATABASE campaign_launcher_service;
CREATE DATABASE campaign_launcher_service_test;
