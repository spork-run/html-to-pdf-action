import fs from 'node:fs';
import path from 'node:path';

export function getInput(name, env = process.env) {
  const key = `INPUT_${name.replace(/ /g, '_').toUpperCase()}`;
  return (env[key] ?? '').trim();
}

export function getBool(name, fallback, env = process.env) {
  const raw = getInput(name, env).toLowerCase();
  if (!raw) return fallback;
  if (raw === 'true' || raw === '1' || raw === 'yes') return true;
  if (raw === 'false' || raw === '0' || raw === 'no') return false;
  throw new Error(`Invalid boolean input "${name}": "${raw}" (expected "true" or "false").`);
}

export function maskSecret(value, write = (s) => process.stdout.write(s)) {
  if (!value) return;
  write(`::add-mask::${value}\n`);
}

export function setOutput(name, value, env = process.env) {
  const outFile = env.GITHUB_OUTPUT;
  const str = String(value ?? '');
  if (!outFile) return;
  const delim = `spork_eof_${Math.random().toString(36).slice(2, 10)}`;
  fs.appendFileSync(outFile, `${name}<<${delim}\n${str}\n${delim}\n`, 'utf8');
}

export function appendSummary(markdown, env = process.env) {
  const summaryFile = env.GITHUB_STEP_SUMMARY;
  if (!summaryFile) return;
  fs.appendFileSync(summaryFile, `${markdown}\n`, 'utf8');
}

export function parseMargin(raw) {
  if (!raw) return undefined;
  if (raw.startsWith('{')) {
    return JSON.parse(raw);
  }
  return { top: raw, right: raw, bottom: raw, left: raw };
}

export async function run(env = process.env, fetchImpl = globalThis.fetch) {
  const url = getInput('url', env);
  const htmlInline = getInput('html', env);
  const htmlFile = getInput('html-file', env);
  const sourceCount = [url, htmlInline, htmlFile].filter(Boolean).length;
  if (sourceCount !== 1) {
    throw new Error('Provide exactly one of "url", "html", or "html-file".');
  }
  if (url && !/^https?:\/\//i.test(url)) {
    throw new Error('Input "url" must start with http:// or https://.');
  }

  let html = htmlInline;
  if (htmlFile) {
    html = fs.readFileSync(path.resolve(htmlFile), 'utf8');
  }

  const sandbox = getBool('sandbox', false, env);
  const apiKey = getInput('api-key', env) || (env.SPORK_API_KEY ?? '').trim();
  if (apiKey) maskSecret(apiKey);
  if (!apiKey && !sandbox) {
    throw new Error(
      'Missing Spork API key. Pass `api-key: ${{ secrets.SPORK_API_KEY }}` (or set SPORK_API_KEY), or explicitly set `sandbox: true` for the keyless /v1/try/pdf sandbox.'
    );
  }

  const baseUrl = (getInput('base-url', env) || 'https://api.spork.run').replace(/\/+$/, '');
  const outputPath = getInput('output-path', env) || 'output.pdf';
  const format = getInput('format', env) || 'a4';
  const landscape = getBool('landscape', false, env);
  const printBackground = getBool('print-background', true, env);
  const blockBanners = getBool('block-banners', false, env);
  const margin = parseMargin(getInput('margin', env));
  const headerHtml = getInput('header-html', env);
  const footerHtml = getInput('footer-html', env);
  const store = sandbox ? true : getBool('store', false, env);
  const idempotencyKey = getInput('idempotency-key', env);

  const payload = {
    format,
    landscape,
    print_background: printBackground,
  };
  if (url) {
    payload.url = url;
    if (blockBanners) payload.block_banners = true;
  } else {
    payload.html = html;
  }
  if (!sandbox) {
    if (margin) payload.margin = margin;
    if (headerHtml) payload.header_html = headerHtml;
    if (footerHtml) payload.footer_html = footerHtml;
    payload.store = store;
    if (!store) payload.response = 'binary';
  }

  const useBinary = !sandbox && !store;
  const endpoint = sandbox ? `${baseUrl}/v1/try/pdf` : `${baseUrl}/v1/pdf`;
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'spork-html-to-pdf-action/1.0.0',
  };
  if (!sandbox) headers.Authorization = `Bearer ${apiKey}`;
  if (idempotencyKey && !sandbox) headers['Idempotency-Key'] = idempotencyKey;

  const started = Date.now();
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Spork HTML to PDF failed (${res.status}): ${errText.slice(0, 500)}`);
  }

  let bytes;
  let signedUrl = '';
  let creditsUsed = res.headers.get('x-spork-credits-charged') ?? '1';
  let jobId = res.headers.get('x-spork-job-id') ?? '';
  let latencyMs = String(Date.now() - started);

  if (useBinary) {
    bytes = new Uint8Array(await res.arrayBuffer());
  } else {
    const data = await res.json();
    signedUrl = data.url ?? '';
    creditsUsed = String(data.credits_used ?? creditsUsed);
    jobId = String(data.job_id ?? jobId);
    latencyMs = String(data.latency_ms ?? latencyMs);
    if (!signedUrl) {
      throw new Error('Spork response did not include a signed download URL.');
    }
    const dl = await fetchImpl(signedUrl);
    if (!dl.ok) {
      throw new Error(`Failed to download PDF from signed URL (${dl.status}).`);
    }
    bytes = new Uint8Array(await dl.arrayBuffer());
  }

  const resolvedPath = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  fs.writeFileSync(resolvedPath, bytes);

  setOutput('path', outputPath, env);
  setOutput('url', signedUrl, env);
  setOutput('bytes', bytes.byteLength, env);
  setOutput('credits-used', creditsUsed, env);
  setOutput('latency-ms', latencyMs, env);
  setOutput('job-id', jobId, env);

  const kb = (bytes.byteLength / 1024).toFixed(1);
  const srcLabel = url ? url : htmlFile ? `\`${htmlFile}\`` : 'Inline HTML';
  const modeLabel = sandbox ? 'Sandbox (`/v1/try`)' : store ? 'Stored (24h signed URL)' : 'Zero-retention (`store: false`)';
  const summary = [
    '### Spork HTML to PDF',
    '',
    '| Field | Value |',
    '| :--- | :--- |',
    `| Source | ${srcLabel} |`,
    `| Saved to | \`${outputPath}\` (${kb} KB · ${format.toUpperCase()}${landscape ? ' Landscape' : ''}) |`,
    `| Mode | ${modeLabel} |`,
    `| Credits / Latency | ${creditsUsed} cr · ${latencyMs} ms |`,
    ...(signedUrl ? [`| Signed URL | [Download PDF](${signedUrl}) |`] : []),
  ].join('\n');
  appendSummary(summary, env);

  return { path: outputPath, url: signedUrl, bytes: bytes.byteLength, creditsUsed, latencyMs, jobId };
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isDirect) {
  run().catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    process.stdout.write(`::error::${msg.replace(/\r?\n/g, '%0A')}\n`);
    process.exitCode = 1;
  });
}
