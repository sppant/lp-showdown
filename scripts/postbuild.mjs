// GitHub Pages serves 404.html for unknown paths. Because every route is rendered by the SPA,
// a copy of index.html as 404.html makes deep links (/bracket, /admin) survive a refresh.
// Pages also answers those unknown paths with HTTP status 404, which link previews and crawlers notice, so each real
// route also gets its own copy (dist/play/index.html and so on): those are served with status 200.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
copyFileSync('dist/index.html', 'dist/404.html');
const ROUTES = ['play', 'bracket', 'hall-of-fame', 'statistics', 'privacy', 'terms', 'admin'];
for (const r of ROUTES) { mkdirSync(`dist/${r}`, { recursive: true }); copyFileSync('dist/index.html', `dist/${r}/index.html`); }
writeFileSync('dist/.nojekyll', '');
console.log(`postbuild: wrote dist/404.html, ${ROUTES.length} route copies and dist/.nojekyll`);
