// https://docs.expo.dev/guides/using-eslint/
import expoConfig from 'eslint-config-expo/flat.js';
import prettierConfig from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';

export default defineConfig([
  expoConfig,
  prettierConfig,
  { ignores: ['node_modules/*', 'ios/*', 'android/*', '.expo/*', 'dist/*'] },
]);
