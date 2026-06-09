(function () {
  if (window.__FROST_GUARD_INSTALLED__) {
    return;
  }
  window.__FROST_GUARD_INSTALLED__ = true;

  const SOURCE = "FROST_GUARD";
  const DEFAULT_GRANULARITY = 10;

  const originals = {
    storage: {},
    performanceNow: null,
    Worker: window.Worker,
    SharedWorker: window.SharedWorker
  };

  const patched = {
    storage: false,
    performance: false,
    workers: false
  };

  const state = {
    mode: "balanced",
    allowlist: [],
    timerGranularityMs: DEFAULT_GRANULARITY,
    origin: location.origin,
    configured: false,
    timerEventSent: false
  };

  function isTrustedOrigin() {
    return state.allowlist.indexOf(state.origin) !== -1;
  }

  function sendEvent(type, details) {
    window.postMessage({
      source: SOURCE,
      type,
      origin: state.origin,
      timestamp: Date.now(),
      details: details || null
    }, "*");
  }

  function makeSecurityError(message) {
    return new DOMException(message, "SecurityError");
  }

  function patchProperty(target, name, value) {
    if (!target) {
      return false;
    }

    try {
      Object.defineProperty(target, name, {
        configurable: false,
        enumerable: true,
        writable: false,
        value
      });
      return true;
    } catch (error) {
      try {
        target[name] = value;
        return true;
      } catch (assignError) {
        return false;
      }
    }
  }

  function patchStorageApi() {
    if (patched.storage) {
      return;
    }

    const storage = navigator.storage;
    if (!storage) {
      return;
    }

    const storageProto = Object.getPrototypeOf(storage);
    if (!storageProto) {
      return;
    }

    originals.storage.getDirectory = storageProto.getDirectory;
    originals.storage.persist = storageProto.persist;
    originals.storage.estimate = storageProto.estimate;

    const wrappedGetDirectory = function () {
      const trusted = isTrustedOrigin();
      sendEvent("OPFS_ATTEMPT");

      if ((state.mode === "strict" || state.mode === "balanced") && !trusted) {
        sendEvent("OPFS_BLOCKED");
        throw makeSecurityError("OPFS blocked by FROST Guard");
      }

      if (state.mode === "monitor" || trusted) {
        sendEvent("OPFS_ALLOWED");
      }

      if (typeof originals.storage.getDirectory !== "function") {
        return Promise.reject(new DOMException("OPFS not supported", "NotSupportedError"));
      }

      return originals.storage.getDirectory.apply(this, arguments);
    };

    const wrappedPersist = function () {
      sendEvent("STORAGE_PERSIST_ATTEMPT");
      if (typeof originals.storage.persist !== "function") {
        return Promise.reject(new DOMException("Storage persist not supported", "NotSupportedError"));
      }
      return originals.storage.persist.apply(this, arguments);
    };

    const wrappedEstimate = function () {
      sendEvent("STORAGE_ESTIMATE_ATTEMPT");
      if (typeof originals.storage.estimate !== "function") {
        return Promise.reject(new DOMException("Storage estimate not supported", "NotSupportedError"));
      }
      return originals.storage.estimate.apply(this, arguments);
    };

    patchProperty(storageProto, "getDirectory", wrappedGetDirectory);
    patchProperty(storageProto, "persist", wrappedPersist);
    patchProperty(storageProto, "estimate", wrappedEstimate);
    patched.storage = true;
  }

  function patchPerformanceNow() {
    if (patched.performance) {
      return;
    }

    const performanceTarget = Object.getPrototypeOf(performance) || performance;
    originals.performanceNow = performanceTarget.now;
    if (typeof originals.performanceNow !== "function") {
      return;
    }

    const wrappedNow = function () {
      const raw = originals.performanceNow.apply(this, arguments);
      if (state.mode === "monitor" || isTrustedOrigin()) {
        return raw;
      }

      const granularity = Math.max(1, Number(state.timerGranularityMs) || DEFAULT_GRANULARITY);
      if (!state.timerEventSent) {
        state.timerEventSent = true;
        sendEvent("TIMER_REDUCED_ACTIVE", { granularityMs: granularity });
      }
      return Math.round(raw / granularity) * granularity;
    };

    patchProperty(performanceTarget, "now", wrappedNow);
    patched.performance = true;
  }

  function wrapWorkerConstructor(OriginalCtor, typeName) {
    const Wrapped = function () {
      const trusted = isTrustedOrigin();
      sendEvent("WORKER_CREATED", {
        workerType: typeName,
        scriptURL: arguments[0] || ""
      });

      if (state.mode === "strict" && !trusted) {
        sendEvent("WORKER_BLOCKED", {
          workerType: typeName,
          scriptURL: arguments[0] || ""
        });
        throw makeSecurityError("Worker blocked by FROST Guard");
      }

      return Reflect.construct(OriginalCtor, arguments, new.target || OriginalCtor);
    };

    try {
      Object.setPrototypeOf(Wrapped, OriginalCtor);
    } catch (error) {
      // Best effort only.
    }
    Wrapped.prototype = OriginalCtor.prototype;
    return Wrapped;
  }

  function patchWorkers() {
    if (patched.workers) {
      return;
    }

    if (typeof originals.Worker === "function") {
      patchProperty(window, "Worker", wrapWorkerConstructor(originals.Worker, "Worker"));
    }

    if (typeof originals.SharedWorker === "function") {
      patchProperty(window, "SharedWorker", wrapWorkerConstructor(originals.SharedWorker, "SharedWorker"));
    }

    patched.workers = true;
  }

  function applyPatches() {
    if (!state.configured) {
      return;
    }

    patchStorageApi();
    patchPerformanceNow();
    patchWorkers();
  }

  function normalizeConfig(config) {
    const allowlist = Array.isArray(config && config.allowlist) ? config.allowlist.filter(Boolean) : [];
    return {
      mode: ["strict", "balanced", "monitor"].includes(config && config.mode) ? config.mode : "balanced",
      allowlist,
      timerGranularityMs: typeof (config && config.timerGranularityMs) === "number" ? config.timerGranularityMs : DEFAULT_GRANULARITY
    };
  }

  function handleInitMessage(data) {
    const next = normalizeConfig(data.config);
    state.mode = next.mode;
    state.allowlist = next.allowlist;
    state.timerGranularityMs = next.timerGranularityMs;
    state.configured = true;
    state.timerEventSent = false;
    applyPatches();
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) {
      return;
    }

    const data = event.data;
    if (!data || data.source !== SOURCE || data.type !== "FROST_GUARD_INIT") {
      return;
    }

    handleInitMessage(data);
  });

  // If the page already started before the init message arrives, keep a minimal
  // defensive posture once the page is configured.
  window.postMessage({
    source: SOURCE,
    type: "FROST_GUARD_READY",
    origin: state.origin,
    timestamp: Date.now()
  }, "*");
})();
