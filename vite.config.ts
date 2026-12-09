import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: ['es2019', 'safari13.1'],
    rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } },
  },
  plugins: [{
    name: 'vite-app-entry',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        // If this HTML is served straight from the repository, it opens the built fallback instead.
        return html.replace(/<script id="unbuilt-entry">[\s\S]*?<\/script>/,
          '<script type="module" src="/src/main.tsx"></script>');
      },
    },
  }, {
    name: 'inline-app-entry',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return html;
        // Serving the entry with the HTML prevents a stale or blocked asset request from stopping startup.
        const entryScript = /^[ \t]*<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"[^>]*><\/script>[ \t]*\r?\n?/m;
        const source = html.match(entryScript)?.[1];
        const entry = Object.values(bundle).find(file => file.type === 'chunk' && file.isEntry &&
          source?.endsWith(`/${file.fileName}`));
        if (entry?.type !== 'chunk' || /<!--|<\/script/i.test(entry.code)) {
          throw new Error('Could not safely embed the application entry in the page.');
        }
        return html.replace(entryScript, '').replace('</body>', () => `<script>${entry.code}</script>\n  </body>`);
      },
    },
  }],
});
