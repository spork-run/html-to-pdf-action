# Spork HTML to PDF Action

Render HTML strings, local `.html` files, or public URLs into print-ready Chromium PDFs in GitHub Actions without installing Puppeteer, Playwright, or wkhtmltopdf.

- **Node 24 · Zero dependencies** — single tiny ESM file using native `fetch`
- **Real headless Chromium** — Flexbox, CSS Grid, SVG, custom fonts, and `@page` print rules
- **Zero-retention by default** — streams raw PDF bytes (`store: false`) directly to disk
- **Safe secret handling** — immediately masks your API key with `::add-mask::`
- **Keyless sandbox option** — try immediately with `sandbox: true` (10 free credits/week, no account required)

## Quickstart

```yaml
name: Build Release PDF
on:
  release:
    types: [published]

jobs:
  pdf:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Render HTML report to PDF
        id: pdf
        uses: spork-run/html-to-pdf-action@v1
        with:
          html-file: docs/release-notes.html
          api-key: ${{ secrets.SPORK_API_KEY }}
          format: a4
          output-path: dist/release-notes.pdf

      - uses: actions/upload-artifact@v4
        with:
          name: release-notes-pdf
          path: ${{ steps.pdf.outputs.path }}
```

### Try Without an Account (`sandbox: true`)

```yaml
- uses: spork-run/html-to-pdf-action@v1
  with:
    html: '<h1>Hello PDF</h1><p>Rendered via Spork headless Chromium.</p>'
    sandbox: true
    output-path: hello.pdf
```

## Inputs

| Input | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `url` | One of 3 | — | Public `http(s)` URL to print to PDF |
| `html` | One of 3 | — | Raw HTML string to render |
| `html-file` | One of 3 | — | Local `.html` file path to read and render |
| `api-key` | No* | `SPORK_API_KEY` env | Spork API key (`${{ secrets.SPORK_API_KEY }}`). *Required unless `sandbox: true`. |
| `sandbox` | No | `false` | Use keyless `/v1/try/pdf` sandbox (10 free/week, 256 KB HTML cap) |
| `output-path` | No | `output.pdf` | Destination PDF path |
| `format` | No | `a4` | `a4`, `letter`, `legal`, `tabloid`, `a5` |
| `landscape` | No | `false` | Landscape orientation (`true`/`false`) |
| `print-background` | No | `true` | Print CSS backgrounds (`true`/`false`) |
| `block-banners` | No | `false` | Hide cookie banners (URL mode) |
| `margin` | No | — | Uniform margin (`"16mm"`) or JSON (`{"top":"20mm","bottom":"20mm"}`) (authenticated only) |
| `header-html` / `footer-html` | No | — | Running page headers/footers (authenticated only) |
| `store` | No | `false` | `false` = zero-retention binary; `true` = also return 24h signed URL |
| `idempotency-key` | No | — | Optional 8–128 char retry key |

## Outputs

`path`, `url`, `bytes`, `credits-used`, `latency-ms`, `job-id`.

## Links

- HTML to PDF API & Free Converter: https://spork.run/convert/html-to-pdf
- API Documentation: https://spork.run/tools/html-to-pdf-api
- Get 1,000 Free Trial Credits: https://spork.run/signup

## License

MIT
