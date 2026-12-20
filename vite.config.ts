import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the build works at /channel-infinity/ on GitHub Pages and anywhere else.
  base: './',
  // The loader resolves the decoder relative to its own module URL.
  optimizeDeps: { exclude: ['three/addons/loaders/DRACOLoader.js'] },
  server: { port: 5173, strictPort: true },
  build: {
    rolldownOptions: {
      output: {
        // Cache the Three.js runtime independently of changes to the set.
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three\/build\/three\.core\.js$/ },
            { name: 'three-renderer', test: /three\/build\/three\.module\.js$/ },
          ],
        },
      },
    },
  },
});
