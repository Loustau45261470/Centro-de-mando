// Todo <script src> y <link rel="stylesheet"> LOCAL de index.html lleva ?v=N. Sin versión, la URL no cambia entre despliegues y un
// navegador/PWA sigue con la copia vieja (ver CLAUDE.md: "bumpear el ?v="). Es parte del corte de versión: una pestaña vieja no puede
// quedarse con un archivo viejo solo porque su URL no cambió.
'use strict';
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const locales = [];
for (const m of html.matchAll(/<script\b[^>]*?\bsrc="([^"]+)"/g)) locales.push({ tag: 'script', url: m[1] });
for (const m of html.matchAll(/<link\b[^>]*?\brel="stylesheet"[^>]*?\bhref="([^"]+)"/g)) locales.push({ tag: 'link', url: m[1] });
const propios = locales.filter(l => !/^(https?:)?\/\//.test(l.url));

test('index.html: todos los script/css locales llevan ?v=N', () => {
  expect(propios.length, 'el test encontró los assets locales').toBeGreaterThan(50);
  const sinVersion = propios.filter(l => !/\?v=\d+$/.test(l.url)).map(l => l.url);
  expect(sinVersion, 'assets locales sin ?v=N').toEqual([]);
});
