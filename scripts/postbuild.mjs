// GitHub Pages serves 404.html for unknown paths. Because every route is rendered by the SPA,
// a copy of index.html as 404.html makes deep links (/hall-of-fame, /admin) survive a refresh.
import { copyFileSync, writeFileSync } from 'node:fs';
copyFileSync('dist/index.html', 'dist/404.html');
writeFileSync('dist/.nojekyll', '');
console.log('postbuild: wrote dist/404.html and dist/.nojekyll');
