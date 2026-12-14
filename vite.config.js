import { defineConfig } from 'vite';
import obfuscatorPlugin from 'vite-plugin-javascript-obfuscator';

export default defineConfig({
  base: './',
  publicDir: false, // Evita que se copien carpetas sueltas sin procesar
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false, // Imprescindible: impide ver el código original en DevTools
    minify: 'terser',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: 'index.html'
      }
    }
  },
  plugins: [
    obfuscatorPlugin({
      include: ['assets/js/**/*.js'],
      exclude: [/node_modules/],
      apply: 'build',
      options: {
        compact: true,
        controlFlowFlattening: true,
        controlFlowFlatteningThreshold: 0.5,
        deadCodeInjection: false,
        debugProtection: false,
        identifierNamesGenerator: 'hexadecimal',
        renameGlobals: false,
        selfDefending: false,
        stringArray: true,
        stringArrayEncoding: ['base64'],
        stringArrayThreshold: 0.75,
        transformObjectKeys: true,
        unicodeEscapeSequence: false
      }
    })
  ]
});