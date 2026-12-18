import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/corporate-brand.css', import.meta.url), 'utf8');

test('the corporate refresh retains original brand and photography references', () => {
  for (const image of [
    '/images/card-shield.webp',
    '/images/founder-laptop.webp',
    '/images/founder-laptop-mobile.webp',
    '/images/independent-shop-owner.webp',
    'https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=600&q=80',
    'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?w=600&q=80',
    'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=600&q=80',
    'https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=600&q=80',
  ]) assert.ok(source.includes(image), 'Original image missing: ' + image);
  assert.match(source, /Protect What Matters\. Upgrade What’s Possible\./);
});

test('brand styling is scoped to the public site, after admin and theme-demo returns', () => {
  assert.match(source, /import '\.\/corporate-brand\.css'/);
  const shell = source.indexOf('return <div className="corporate-shell">');
  assert.ok(shell > source.indexOf('if(themeDemo)return <ThemeExperience'));
  assert.ok(shell > source.indexOf("if(path==='/admin')return"));
  assert.match(source, /<main id="main" tabIndex=\{-1\}>/);
  for (const token of ['#0d1b2a', '#c0c0c0', '#00b4d8', '#e59a58']) assert.ok(css.includes(token));
  assert.match(css, /prefers-reduced-motion/);
});
