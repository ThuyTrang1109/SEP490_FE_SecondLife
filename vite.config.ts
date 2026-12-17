import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    define: {
      global: 'window',
    },
    server: {
      allowedHosts: [
        'clinking-slicing-visibly.ngrok-free.dev',
        '.ngrok-free.dev',
        '.ngrok-free.app',
        '.ngrok.io',
      ],

      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api': {
          target: process.env.VITE_API_TARGET || 'https://be-secondlife.onrender.com',
          changeOrigin: true,
        },
        '/ws': {
          target: process.env.VITE_API_TARGET || 'https://be-secondlife.onrender.com',
          changeOrigin: true,
          ws: true,
        },
      },
    },
    build: {
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-icons': ['lucide-react'],
            'vendor-ws': ['@stomp/stompjs', 'sockjs-client'],
            'vendor-three': ['three'],
          },
        },
      },
    },
  };
});
