// Copy the built card into a View Assist integration's js_modules folder.
// Usage: VA_JS_MODULES=/path/to/custom_components/view_assist/js_modules npm run deploy
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const target = process.env.VA_JS_MODULES;
const source = 'dist/view_assist_card.js';

if (!target) {
  console.error('Set VA_JS_MODULES to the View Assist js_modules directory.');
  process.exit(1);
}
if (!existsSync(source)) {
  console.error(`${source} not found - run "npm run build" first.`);
  process.exit(1);
}
copyFileSync(source, join(target, 'view_assist_card.js'));
console.info(`Copied ${source} -> ${target}`);
