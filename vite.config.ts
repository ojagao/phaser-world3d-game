import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages の /<repo>/ 配下でも動くよう、相対パスで出力する
  base: './',
  server: { host: '127.0.0.1' },
  build: { chunkSizeWarningLimit: 2000, target: 'es2022' },
});
