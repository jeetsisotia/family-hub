# QR dependencies

These dependencies are included locally. Generating or reading a QR code does not
contact an external QR service, load a CDN script or incur a service fee.

## Nayuki QR Code generator

- Author: Project Nayuki.
- License: MIT, retained at the top of both the TypeScript source and built module.
- Upstream: <https://github.com/nayuki/QR-Code-generator>.
- Source file: `typescript-javascript/qrcodegen.ts`.
- Retrieved upstream Git blob: `e2ef90b2eede8b3ce36fc03dc21d9e4f66b06fdd`.
- Local source: [qrcodegen.ts](../../tools/vendor/qrcodegen.ts).
- Browser module: [qrcodegen.mjs](qrcodegen.mjs).
- Local changes: trailing whitespace normalized; TypeScript transformed into
  JavaScript using Node 24's built-in transformer; ESM exports appended. The QR
  encoder logic is unchanged. The built module records the SHA-256 digest of its
  local source in its first line.
- To rebuild after deliberately reviewing a source update:
  `node tools/vendor/build-qr.mjs`. The checked-in browser module needs no build
  step or TypeScript dependency at runtime.

## jsQR

- Package: `jsqr`, version 1.4.0.
- Upstream contributors include Cosmo Wolfe and Jefff Nelson.
- License: Apache-2.0, included in [LICENSE-jsqr.txt](LICENSE-jsqr.txt).
- Upstream: <https://github.com/cozmo/jsQR>.
- Source file: `dist/jsQR.js`.
- Retrieved upstream Git blob: `99ea9df26907009e5553233ffe03c529c1521739`.
- Browser module: [jsqr.mjs](jsqr.mjs).
- Local changes: trailing whitespace normalized and an ESM wrapper/export added
  around the upstream UMD bundle. The decoder logic is unchanged.
- The module is imported only when an image/frame is decoded. It receives local
  RGBA pixels and does not access the network or request camera permission.

## Validation

`tools/web-test/utility-tools.mjs` independently reads the encoder's generated
symbols with jsQR, covering numeric/alphanumeric content, URLs, line breaks,
Hindi/Japanese/emoji UTF-8 content, inverted symbols and blank images. The wrapper
adds UTF-8 ECI 26 for Unicode byte data and a four-module quiet zone in SVG output.
Size/input limits and retained licenses are tested. Camera lifecycle and account
switch guards have separate tests in `tools/web-test/utility-panel.mjs`.

Browser camera capability is checked at runtime. Only an explicit Scan button
calls `getUserMedia`; cancellation, hiding the page, account reset and unmount
stop acquired tracks and invalidate late permission results. Relevant API docs:
[getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
and [BarcodeDetector support discovery](https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector/getSupportedFormats_static).
