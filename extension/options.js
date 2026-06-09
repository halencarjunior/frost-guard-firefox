(function () {
  const allowlistEl = document.getElementById("allowlist");
  const eventsEl = document.getElementById("events");
  const refreshBtn = document.getElementById("refresh");
  const clearLogsBtn = document.getElementById("clearLogs");

  let state = {
    allowlist: [],
    events: []
  };

  function sendMessage(message) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(message, (response) => {
        resolve(response || null);
      });
    });
  }

  function renderAllowlist() {
    allowlistEl.innerHTML = "";

    if (!state.allowlist.length) {
      const empty = document.createElement("li");
      empty.textContent = "No allowlisted origins yet.";
      allowlistEl.appendChild(empty);
      return;
    }

    for (const origin of state.allowlist) {
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = origin;
      const remove = document.createElement("button");
      remove.textContent = "Remove";
      remove.className = "danger";
      remove.addEventListener("click", async () => {
        const response = await sendMessage({ type: "FROST_GUARD_REMOVE_ALLOWLIST", origin });
        if (response && response.ok) {
          state.allowlist = response.allowlist || [];
          renderAllowlist();
        }
      });
      li.appendChild(label);
      li.appendChild(remove);
      allowlistEl.appendChild(li);
    }
  }

  function renderEvents() {
    eventsEl.innerHTML = "";
    const items = (state.events || []).slice(-50).reverse();

    if (!items.length) {
      const empty = document.createElement("li");
      empty.textContent = "No stored events.";
      eventsEl.appendChild(empty);
      return;
    }

    for (const event of items) {
      const li = document.createElement("li");
      const left = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = event.type;
      const meta = document.createElement("div");
      meta.className = "muted";
      meta.textContent = `${event.origin || "unknown"} - ${new Date(event.timestamp || Date.now()).toLocaleString()}`;
      left.appendChild(title);
      left.appendChild(meta);
      li.appendChild(left);
      eventsEl.appendChild(li);
    }
  }

  async function loadState() {
    const response = await sendMessage({ type: "FROST_GUARD_GET_STATE" });
    if (response && response.ok && response.state) {
      state = response.state;
    }
    renderAllowlist();
    renderEvents();
  }

  refreshBtn.addEventListener("click", loadState);

  clearLogsBtn.addEventListener("click", async () => {
    const response = await sendMessage({ type: "FROST_GUARD_CLEAR_LOGS" });
    if (response && response.ok) {
      state.events = [];
      renderEvents();
    }
  });

  loadState();
})();
