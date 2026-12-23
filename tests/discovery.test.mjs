import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';

test('public previews use owned domains and service guidance stays visible', () => {
  const html = readFileSync('index.html','utf8');
  const app = readFileSync('src/main.tsx','utf8');
  const builder = readFileSync('scripts/build-pages.mjs','utf8');
  assert.doesNotMatch(html,/amplifyapp\.com/);
  assert.ok(app.includes('https://www.smartbridge-fet.co.za/learn'));
  assert.ok(app.includes('<ServiceBrief/>') && builder.includes('createElement(ServiceBrief)'));
  assert.ok(builder.includes("p!=='admin'&&p!=='account'&&!demoRoutes.has(p)"));
});
