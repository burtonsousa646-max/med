// Feature toggles для web-приложений — ai/rules/frontend.md, раздел «Feature toggles», и ADR 0001.
//
// SDK Unleash в браузере нет: флаги приходят от gateway операцией getFeatureFlags.
// - host передаёт готовые флаги через flags или задаёт load для загрузки через QueryClientProvider;
// - featureFlagsQueryKey позволяет перезапросить флаги в режиме load;
// - module читает флаг хуком useFeatureFlag<FeatureFlags>(FLAGS.x);
// - тесты задают флаги через <FeatureFlagsTestProvider flags={…}>.
export {
  FeatureFlagsProvider,
  featureFlagsQueryKey,
  type FeatureFlagsProviderProps,
} from './FeatureFlagsProvider'
export {
  FeatureFlagsTestProvider,
  type FeatureFlagsTestProviderProps,
} from './FeatureFlagsTestProvider'
export { useFeatureFlag } from './useFeatureFlag'
