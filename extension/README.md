# FROST Guard for Firefox

This folder contains the Firefox-oriented build of FROST Guard.

## What it does

- Blocks `navigator.storage.getDirectory()` outside the allowlist in `strict` and `balanced` modes.
- Reduces `performance.now()` precision outside the allowlist.
- Logs OPFS, storage, timer, and worker activity.
- Lets you manage the allowlist from the popup and options page.
- Supports a simple header-removal mitigation through `declarativeNetRequest` where available.

## Installation for development

1. Open `about:debugging`
2. Click `This Firefox`
3. Click `Load Temporary Add-on`
4. Select `manifest.json` from this `firefox-extension/` folder

## Testing

Use the shared `test-page.html` at the repository root, or serve this folder locally and open a page that calls `navigator.storage.getDirectory()`.

## Notes

- Firefox support for MV3 APIs can vary by version.
- The MAIN-world injection path is implemented best-effort and should be tested on the target Firefox version you plan to support.
- If you want to publish this build, package this folder as a separate release artifact.
