import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  // 相对路径：静态托管 / 解压后任意目录都能找到 JS/CSS
  // 注意：浏览器直接双击 file:// 仍可能拦 ES module，请用预览服或上传平台
  base: './',
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'esnext',
    assetsDir: 'assets',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        versus: resolve(__dirname, 'index-versus.html'),
      },
    },
  },
});
