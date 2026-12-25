import { defineConfig } from 'vite'

export default defineConfig({
	server: {
		host: true,
		port: 5173,
		strictPort: true,
		proxy: {
			'/socket.io': {
				target: 'https://elsewhere-trn1.onrender.com',
				changeOrigin: true,
				ws: true,
				xfwd: true,
			},
		},
	},
	// Allow production build without proxy by setting the io path
	// When deployed, the client will connect to relative path
})
