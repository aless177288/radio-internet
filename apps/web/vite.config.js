export default {
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api/': {
        target: process.env.VITE_API_TARGET || 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
}
