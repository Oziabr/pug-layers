'use strict';

const pug       = require('pug');
const express   = require('express');
const path      = require('path');
const request   = require('supertest');
const pugLayers = require('./index');

const VIEWS = path.join(__dirname, 'test/views');

function makeApp() {
  Object.keys(pug.cache).forEach(k => delete pug.cache[k]);
  const app = express();
  app.set('views', VIEWS);
  app.set('view engine', 'pug');
  app.use(pugLayers);
  return app;
}

// ── view name parsing ─────────────────────────────────────────────────────────

describe('view name parsing', () => {
  test('resolves extension from view engine when omitted', async () => {
    const app = makeApp();
    app.get('/t', (req, res) => res.render('page', { title: 'X' }));
    const { status, text } = await request(app).get('/t');
    expect(status).toBe(200);
    expect(text).toContain('<!DOCTYPE');
  });

  test('accepts explicit .pug extension', async () => {
    const app = makeApp();
    app.get('/t', (req, res) => res.render('page.pug', { title: 'X' }));
    const { status, text } = await request(app).get('/t');
    expect(status).toBe(200);
    expect(text).toContain('<!DOCTYPE');
  });

  test('parses layer suffix without extension', async () => {
    const app = makeApp();
    app.get('/t', (req, res) => res.render('page:1', { title: 'X' }));
    const { status, text } = await request(app).get('/t');
    expect(status).toBe(200);
    expect(text).not.toContain('<!DOCTYPE');
  });

  test('parses layer suffix with explicit extension', async () => {
    const app = makeApp();
    app.get('/t', (req, res) => res.render('page.pug:1', { title: 'X' }));
    const { status, text } = await request(app).get('/t');
    expect(status).toBe(200);
    expect(text).not.toContain('<!DOCTYPE');
  });
});

// ── pug.cache population ──────────────────────────────────────────────────────

describe('pug.cache', () => {
  test('full page cached under absolute filename', async () => {
    const app = makeApp();
    app.get('/t', (req, res) => res.render('page', {}));
    await request(app).get('/t');
    expect(pug.cache[path.join(VIEWS, 'page.pug')]).toBeDefined();
  });

  test('layer render cached under filename:layer key', async () => {
    const app = makeApp();
    app.get('/t', (req, res) => res.render('page:1', {}));
    await request(app).get('/t');
    expect(pug.cache[path.join(VIEWS, 'page.pug') + ':1']).toBeDefined();
  });

  test('second request hits cache — same function reference', async () => {
    const app = makeApp();
    app.get('/t', (req, res) => res.render('page:1', { title: 'X' }));
    await request(app).get('/t');
    const fn = pug.cache[path.join(VIEWS, 'page.pug') + ':1'];
    await request(app).get('/t');
    expect(pug.cache[path.join(VIEWS, 'page.pug') + ':1']).toBe(fn);
  });

  test('each layer gets its own cache entry', async () => {
    const app = makeApp();
    app.get('/l0', (req, res) => res.render('page:0', {}));
    app.get('/l1', (req, res) => res.render('page:1', {}));
    app.get('/l2', (req, res) => res.render('page:2', {}));
    await Promise.all(['/l0', '/l1', '/l2'].map(r => request(app).get(r)));
    const base = path.join(VIEWS, 'page.pug');
    expect(pug.cache[base + ':0']).toBeDefined();
    expect(pug.cache[base + ':1']).toBeDefined();
    expect(pug.cache[base + ':2']).toBeDefined();
  });
});

// ── layer fragment output ─────────────────────────────────────────────────────

describe('layer fragment output', () => {
  let app;

  beforeAll(() => {
    app = makeApp();
    app.get('/l0',   (req, res) => res.render('page:0', {}));
    app.get('/l1',   (req, res) => res.render('page:1', { title: 'Hello' }));
    app.get('/l2',   (req, res) => res.render('page:2', { title: 'Hello' }));
    app.get('/full', (req, res) => res.render('page',   { title: 'Hello' }));
  });

  test('layer 0 — innermost block only', async () => {
    const { text } = await request(app).get('/l0');
    expect(text).not.toContain('class="title"');
    expect(text).not.toContain('<nav');
    expect(text).not.toContain('<!DOCTYPE');
  });

  test('layer 1 — page content, no nav', async () => {
    const { text } = await request(app).get('/l1');
    expect(text).toContain('class="title"');
    expect(text).toContain('Hello');
    expect(text).not.toContain('<nav');
    expect(text).not.toContain('<!DOCTYPE');
  });

  test('layer 2 — nav + page content, no layout', async () => {
    const { text } = await request(app).get('/l2');
    expect(text).toContain('<nav');
    expect(text).toContain('class="title"');
    expect(text).not.toContain('class="layout"');
    expect(text).not.toContain('<!DOCTYPE');
  });

  test('no layer — full html document', async () => {
    const { text } = await request(app).get('/full');
    expect(text).toContain('<!DOCTYPE');
    expect(text).toContain('class="layout"');
    expect(text).toContain('<nav');
    expect(text).toContain('class="title"');
  });
});
