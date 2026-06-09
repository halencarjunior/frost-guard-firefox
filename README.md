# FROST Guard for Firefox

FROST Guard for Firefox is a defensive Firefox extension MVP that tries to reduce the attack surface of OPFS-based side channels.

## What problem it addresses

FROST is a side-channel idea that uses the Origin Private File System, or OPFS, to create or read large files and then measure storage latency from JavaScript. On some systems, that can leak useful timing information about the storage device.

This extension does not fix the browser bug or remove the underlying channel. It only makes the attack harder on untrusted sites.

## What the extension does

- Blocks `navigator.storage.getDirectory()` outside the allowlist in `strict` and `balanced` modes.
- Lets trusted origins through using an allowlist.
- Reduces `performance.now()` precision outside the allowlist.
- Logs OPFS, storage, timer, and worker activity.
- Shows alerts and recent events in the popup.
- Offers a simple options page to manage the allowlist and clear logs.
- Uses a static `declarativeNetRequest` ruleset as a best-effort mitigation where supported.

## Modes

- `strict`: blocks OPFS outside the allowlist, reduces timers, and blocks Workers outside the allowlist.
- `balanced`: blocks OPFS outside the allowlist and reduces timers.
- `monitor`: does not block, but still records attempts.

## Installation

1. Open `about:debugging`
2. Click `This Firefox`
3. Click `Load Temporary Add-on`
4. Select `manifest.json` from the `extension/` folder

## How to test

1. Create or open a local page that calls `navigator.storage.getDirectory()`.
2. Load the extension.
3. Visit the page on an origin that is not allowlisted.
4. Confirm the call fails with `SecurityError`.
5. Open the popup and add the origin to the allowlist.
6. Reload the page and test again.
7. Confirm `performance.now()` returns rounded values outside the allowlist.

Example test page:

```html
<!doctype html>
<button id="test">Test OPFS</button>
<pre id="out"></pre>
<script>
  document.getElementById("test").onclick = async () => {
    try {
      await navigator.storage.getDirectory();
      document.getElementById("out").textContent = "OPFS allowed";
    } catch (error) {
      document.getElementById("out").textContent = `${error.name}: ${error.message}`;
    }
  };
</script>
```

## Test page

A ready-to-use test page lives at [`test-page.html`](./test-page.html).

How to use it:

1. Open the file from a local web server, ideally `http://localhost`, so OPFS is available.
2. Load the extension in `about:debugging`.
3. Open the test page and click `Run all`.
4. Observe the OPFS result, timer precision, and Worker behavior.
5. Use the popup to add or remove the origin from the allowlist and run the tests again.

## Local server

To serve the repository folder with a single Python command:

```bash
python serve.py
```

Optional custom port:

```bash
python serve.py 8080
```

Then open:

- `http://127.0.0.1:8000/test-page.html`
- or the custom port you chose

## Limitations

- This is not a definitive fix.
- There can still be race conditions before the injected script fully patches the page.
- Some legitimate sites may break, especially sites that rely on OPFS or high-resolution timing.
- Worker and Service Worker coverage may need future hardening.
- The ideal mitigation depends on browser internals, not just an extension.
- Firefox support for MV3 APIs can vary by version, so behavior should be tested on the target browser version.

## Next steps

- Stronger interception in Workers.
- An audit dashboard by origin.
- Heuristics for fast storage growth.
- Detection of tight I/O loops.
- Chrome/Edge parity refinements.
- Automated Playwright tests.

## References

- [New FROST Attack Lets Websites Track Your SSD Activity via Browser Side-Channel](https://thehackernews.com/2026/06/new-frost-attack-lets-websites-track.html)
- [FROST paper PDF](https://hannesweissteiner.com/pdfs/frost.pdf)

## Project structure

```text
frost-guard-firefox/
  .github/
    workflows/
      package-extension.yml
  extension/
    manifest.json
    background.js
    content-script.js
    injected.js
    popup.html
    popup.js
    popup.css
    options.html
    options.js
    options.css
    rules.json
    README.md
  test-page.html
  serve.py
  README.md
```
