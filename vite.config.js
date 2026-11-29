import { defineConfig } from 'vite';

// Pagina 构建配置：纯前端，无后端、无 API。
// base 使用相对路径，便于部署到任意子目录（如静态托管 / Qoder Sites）。
export default defineConfig({
  base: './',
  server: {
    host: true, // 允许局域网访问，方便手机端在同一 Wi-Fi 下预览
    port: 5173,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
  },
});
