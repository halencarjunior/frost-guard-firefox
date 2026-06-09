const DEFAULT_STATE = {
  mode: "balanced",
  allowlist: [],
  events: [],
  statsByOrigin: {},
  timerGranularityMs: 10
};

const MAX_EVENTS = 300;
const DNR_RULESET_ID = "remove-coop-coep";

function storageGet(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, resolve);
  });
}

function storageSet(items) {
  return new Promise((resolve) => {
    chrome.storage.local.set(items, resolve);
  });
}

function updateRulesets(enable) {
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateEnabledRulesets) {
    return Promise.resolve();
  }

  const payload = enable
    ? { enableRulesetIds: [DNR_RULESET_ID], disableRulesetIds: [] }
    : { enableRulesetIds: [], disableRulesetIds: [DNR_RULESET_ID] };

  return new Promise((resolve, reject) => {
    chrome.declarativeNetRequest.updateEnabledRulesets(payload, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve();
    });
  });
}

async function ensureDefaults() {
  const stored = await storageGet(Object.keys(DEFAULT_STATE));
  const patch = {};

  for (const [key, value] of Object.entries(DEFAULT_STATE)) {
    if (stored[key] === undefined) {
      patch[key] = value;
    }
  }

  if (Object.keys(patch).length > 0) {
    await storageSet(patch);
  }

  return { ...DEFAULT_STATE, ...stored, ...patch };
}

function normalizeOrigin(origin) {
  return typeof origin === "string" ? origin : "";
}

function ensureOriginStats(statsByOrigin, origin) {
  if (!statsByOrigin[origin]) {
    statsByOrigin[origin] = {
      total: 0,
      opfsAttempts: 0,
      lastEventAt: 0,
      byType: {}
    };
  }

  return statsByOrigin[origin];
}

async function recordEvent(event) {
  const origin = normalizeOrigin(event.origin);
  const state = await storageGet(["events", "statsByOrigin"]);
  const events = Array.isArray(state.events) ? state.events.slice() : [];
  const statsByOrigin = state.statsByOrigin && typeof state.statsByOrigin === "object"
    ? { ...state.statsByOrigin }
    : {};

  const enriched = {
    source: "FROST_GUARD",
    timestamp: Date.now(),
    ...event,
    origin
  };

  events.push(enriched);
  while (events.length > MAX_EVENTS) {
    events.shift();
  }

  const stats = ensureOriginStats(statsByOrigin, origin);
  stats.total += 1;
  stats.lastEventAt = enriched.timestamp;
  stats.byType[enriched.type] = (stats.byType[enriched.type] || 0) + 1;

  if (enriched.type === "OPFS_ATTEMPT") {
    stats.opfsAttempts += 1;
  }

  await storageSet({ events, statsByOrigin });
}

async function setMode(mode) {
  const nextMode = ["strict", "balanced", "monitor"].includes(mode) ? mode : DEFAULT_STATE.mode;
  await storageSet({ mode: nextMode });
  await updateRulesets(nextMode !== "monitor");
  return nextMode;
}

function getSenderOrigin(sender) {
  if (sender && sender.origin) {
    return sender.origin;
  }
  if (sender && sender.tab && sender.tab.url) {
    try {
      return new URL(sender.tab.url).origin;
    } catch (error) {
      return "";
    }
  }
  return "";
}

chrome.runtime.onInstalled.addListener(() => {
  ensureDefaults().catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  ensureDefaults().then((state) => updateRulesets(state.mode !== "monitor")).catch(() => {});
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") {
    return;
  }
  if (changes.mode) {
    updateRulesets(changes.mode.newValue !== "monitor").catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    const type = message && message.type;

    if (type === "FROST_GUARD_REQUEST_MAIN_WORLD_INJECTION") {
      const tabId = sender && sender.tab && sender.tab.id;
      const frameId = sender && typeof sender.frameId === "number" ? sender.frameId : 0;

      if (typeof tabId === "number" && chrome.scripting && chrome.scripting.executeScript) {
        try {
          await chrome.scripting.executeScript({
            target: {
              tabId,
              frameIds: [frameId]
            },
            files: ["injected.js"],
            world: "MAIN"
          });
          sendResponse({ ok: true, injected: "scripting" });
          return;
        } catch (error) {
          sendResponse({ ok: false, error: error && error.message ? error.message : "injection_failed" });
          return;
        }
      }

      sendResponse({ ok: false, error: "scripting_unavailable" });
      return;
    }

    if (type === "FROST_GUARD_EVENT") {
      const event = message.event || {};
      const origin = normalizeOrigin(event.origin || getSenderOrigin(sender));
      await recordEvent({ ...event, origin });
      sendResponse({ ok: true });
      return;
    }

    if (type === "FROST_GUARD_GET_STATE") {
      const state = await ensureDefaults();
      sendResponse({ ok: true, state });
      return;
    }

    if (type === "FROST_GUARD_SET_MODE") {
      const mode = await setMode(message.mode);
      const state = await ensureDefaults();
      sendResponse({ ok: true, mode, state });
      return;
    }

    if (type === "FROST_GUARD_ADD_ALLOWLIST") {
      const origin = normalizeOrigin(message.origin);
      const state = await ensureDefaults();
      const allowlist = Array.from(new Set([...(Array.isArray(state.allowlist) ? state.allowlist : []), origin])).filter(Boolean);
      await storageSet({ allowlist });
      sendResponse({ ok: true, allowlist });
      return;
    }

    if (type === "FROST_GUARD_REMOVE_ALLOWLIST") {
      const origin = normalizeOrigin(message.origin);
      const state = await ensureDefaults();
      const allowlist = (Array.isArray(state.allowlist) ? state.allowlist : []).filter((item) => item !== origin);
      await storageSet({ allowlist });
      sendResponse({ ok: true, allowlist });
      return;
    }

    if (type === "FROST_GUARD_CLEAR_LOGS") {
      await storageSet({ events: [], statsByOrigin: {} });
      sendResponse({ ok: true });
      return;
    }

    sendResponse({ ok: false, error: "unknown_message" });
  })().catch((error) => {
    sendResponse({
      ok: false,
      error: error && error.message ? error.message : "unexpected_error"
    });
  });

  return true;
});

ensureDefaults().then((state) => updateRulesets(state.mode !== "monitor")).catch(() => {});
