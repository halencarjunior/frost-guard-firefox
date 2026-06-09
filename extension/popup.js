(function () {
  const els = {
    currentOrigin: document.getElementById("currentOrigin"),
    currentMode: document.getElementById("currentMode"),
    modeSelect: document.getElementById("modeSelect"),
    allowlistToggle: document.getElementById("allowlistToggle"),
    openOptions: document.getElementById("openOptions"),
    opfsCount: document.getElementById("opfsCount"),
    allowlistedState: document.getElementById("allowlistedState"),
    events: document.getElementById("events"),
    refresh: document.getElementById("refresh")
  };

  let currentTabOrigin = "";
  let state = {
    mode: "balanced",
    allowlist: [],
    events: [],
    statsByOrigin: {}
  };
  let refreshTimer = null;

  function getActiveTab() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve((tabs && tabs[0]) || null);
      });
    });
  }

  function sendMessage(message) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(message, (response) => {
        resolve(response || null);
      });
    });
  }

  function sendTabRefresh() {
    if (!currentTabOrigin) {
      return;
    }
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || typeof tab.id !== "number") {
        return;
      }
      chrome.tabs.sendMessage(tab.id, { type: "FROST_GUARD_FORCE_REFRESH" }, () => {
        void chrome.runtime.lastError;
      });
    });
  }

  function safeOrigin(url) {
    try {
      const origin = new URL(url).origin;
      return origin === "null" ? "" : origin;
    } catch (error) {
      return "";
    }
  }

  function updateAllowlistButton() {
    const allowlisted = state.allowlist.includes(currentTabOrigin);
    els.allowlistedState.textContent = allowlisted ? "Yes" : "No";
    els.allowlistToggle.textContent = allowlisted
      ? "Remove origin from allowlist"
      : "Add origin to allowlist";
  }

  function renderEvents() {
    const relevant = (state.events || [])
      .filter((event) => event.origin === currentTabOrigin)
      .slice(-5)
      .reverse();

    els.events.innerHTML = "";

    if (relevant.length === 0) {
      const empty = document.createElement("li");
      empty.textContent = "No events recorded for this origin yet.";
      els.events.appendChild(empty);
      return;
    }

    for (const event of relevant) {
      const li = document.createElement("li");
      const type = document.createElement("span");
      type.className = "type";
      type.textContent = event.type;
      const meta = document.createElement("span");
      meta.className = "meta";
      meta.textContent = new Date(event.timestamp || Date.now()).toLocaleString();
      li.appendChild(type);
      li.appendChild(meta);
      els.events.appendChild(li);
    }
  }

  function renderCounts() {
    const stats = state.statsByOrigin && state.statsByOrigin[currentTabOrigin];
    els.opfsCount.textContent = String(stats ? stats.opfsAttempts || 0 : 0);
  }

  async function loadState() {
    const [tab, response] = await Promise.all([
      getActiveTab(),
      sendMessage({ type: "FROST_GUARD_GET_STATE" })
    ]);

    currentTabOrigin = tab && tab.url ? safeOrigin(tab.url) : "";
    els.currentOrigin.textContent = currentTabOrigin || "Unavailable on this page";

    if (response && response.ok && response.state) {
      state = response.state;
    }

    els.currentMode.textContent = state.mode || "balanced";
    els.modeSelect.value = state.mode || "balanced";
    updateAllowlistButton();
    renderCounts();
    renderEvents();
  }

  els.modeSelect.addEventListener("change", async () => {
    const nextMode = els.modeSelect.value;
    const response = await sendMessage({ type: "FROST_GUARD_SET_MODE", mode: nextMode });
    if (response && response.ok) {
      state.mode = response.mode || nextMode;
      els.currentMode.textContent = state.mode;
      sendTabRefresh();
    }
  });

  els.allowlistToggle.addEventListener("click", async () => {
    if (!currentTabOrigin) {
      return;
    }

    const allowlisted = state.allowlist.includes(currentTabOrigin);
    const type = allowlisted ? "FROST_GUARD_REMOVE_ALLOWLIST" : "FROST_GUARD_ADD_ALLOWLIST";
    const response = await sendMessage({ type, origin: currentTabOrigin });
    if (response && response.ok) {
      state.allowlist = response.allowlist || [];
      updateAllowlistButton();
      sendTabRefresh();
    }
  });

  els.openOptions.addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });

  els.refresh.addEventListener("click", loadState);

  function startAutoRefresh() {
    if (refreshTimer) {
      clearInterval(refreshTimer);
    }
    refreshTimer = setInterval(() => {
      loadState();
    }, 1500);
  }

  window.addEventListener("unload", () => {
    if (refreshTimer) {
      clearInterval(refreshTimer);
    }
  });

  loadState().then(startAutoRefresh);
})();
