(function () {
  if (window.__FROST_GUARD_CONTENT_INSTALLED__) {
    return;
  }
  window.__FROST_GUARD_CONTENT_INSTALLED__ = true;

  const EXTENSION_URL = chrome.runtime.getURL("injected.js");
  const MESSAGE_SOURCE = "FROST_GUARD";

  let cachedConfig = null;

  function safeOriginFromLocation() {
    try {
      return window.location.origin;
    } catch (error) {
      return "";
    }
  }

  function storageGet(keys, callback) {
    chrome.storage.local.get(keys, (items) => {
      callback(items || {});
    });
  }

  function buildConfig(items) {
    return {
      mode: ["strict", "balanced", "monitor"].includes(items.mode) ? items.mode : "balanced",
      allowlist: Array.isArray(items.allowlist) ? items.allowlist : [],
      timerGranularityMs: typeof items.timerGranularityMs === "number" ? items.timerGranularityMs : 10
    };
  }

  function injectMainWorldScript() {
    const script = document.createElement("script");
    script.src = EXTENSION_URL;
    script.async = false;
    script.dataset.frostGuard = "injected";
    script.onload = () => script.remove();
    script.onerror = () => script.remove();

    const root = document.documentElement || document.head || document.body;
    if (root) {
      root.appendChild(script);
    }
  }

  function postConfigToPage(config) {
    window.postMessage({
      source: MESSAGE_SOURCE,
      type: "FROST_GUARD_INIT",
      origin: safeOriginFromLocation(),
      timestamp: Date.now(),
      config
    }, "*");
  }

  function refreshConfig() {
    storageGet(["mode", "allowlist", "timerGranularityMs"], (items) => {
      cachedConfig = buildConfig(items);
      postConfigToPage(cachedConfig);
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) {
      return;
    }

    const data = event.data;
    if (!data || data.source !== MESSAGE_SOURCE) {
      return;
    }

    if (data.type === "FROST_GUARD_INIT" || data.type === "FROST_GUARD_READY") {
      return;
    }

    if (typeof data.type === "string") {
      chrome.runtime.sendMessage({
        type: "FROST_GUARD_EVENT",
        event: {
          source: MESSAGE_SOURCE,
          type: data.type,
          origin: data.origin || safeOriginFromLocation(),
          timestamp: typeof data.timestamp === "number" ? data.timestamp : Date.now(),
          details: data.details || null
        }
      });
    }
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== "FROST_GUARD_FORCE_REFRESH") {
      return;
    }
    refreshConfig();
  });

  chrome.runtime.sendMessage({ type: "FROST_GUARD_REQUEST_MAIN_WORLD_INJECTION" }, () => {
    void chrome.runtime.lastError;
  });

  injectMainWorldScript();
  refreshConfig();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", refreshConfig, { once: true });
  }
})();
