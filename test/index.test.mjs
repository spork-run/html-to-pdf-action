import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run } from '../dist/index.mjs';

test('html-to-pdf-action reads local html-file and streams zero-retention binary PDF', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spork-pdf-'));
  const htmlPath = path.join(dir, 'invoice.html');
  const outPath = path.join(dir, 'invoice.pdf');
  fs.writeFileSync(htmlPath, '<h1>Invoice #42</h1>', 'utf8');

  let captured;
  const mockFetch = async (url, init) => {
    captured = { url, headers: init.headers, body: JSON.parse(init.body) };
    return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
      status: 200,
      headers: { 'content-type': 'application/pdf', 'x-spork-credits-charged': '1', 'x-spork-job-id': 'job_pdf1' },
    });
  };

  const res = await run(
    {
      'INPUT_HTML-FILE': htmlPath,
      'INPUT_API-KEY': 'spork_live_test',
      'INPUT_OUTPUT-PATH': outPath,
      INPUT_FORMAT: 'letter',
      INPUT_MARGIN: '16mm',
    },
    mockFetch
  );

  assert.equal(captured.url, 'https://api.spork.run/v1/pdf');
  assert.equal(captured.body.html, '<h1>Invoice #42</h1>');
  assert.equal(captured.body.format, 'letter');
  assert.deepEqual(captured.body.margin, { top: '16mm', right: '16mm', bottom: '16mm', left: '16mm' });
  assert.equal(captured.body.store, false);
  assert.equal(captured.body.response, 'binary');
  assert.equal(res.bytes, 4);
  assert.equal(fs.readFileSync(outPath).toString('ascii'), '%PDF');
});

test('html-to-pdf-action rejects passing both url and html', async () => {
  await assert.rejects(
    () => run({ INPUT_URL: 'https://example.com', INPUT_HTML: '<p>hi</p>', 'INPUT_API-KEY': 'k' }, async () => new Response('')),
    /Provide exactly one/
  );
});
