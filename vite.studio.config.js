import {defineConfig} from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({plugins:[vue()],base:'./',build:{outDir:'../音乐工作台独立版/app',emptyOutDir:false,rollupOptions:{input:'studio.html'}}})
