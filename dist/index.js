// src/contract.ts
var PROTOCOL = 1;
var EVENTS = ["theme", "network", "browserClosed"];
var ERROR_CODES = [
  "not_in_superapp",
  "not_supported",
  "denied",
  "cancelled",
  "unavailable",
  "not_allowed",
  "unknown_method",
  "timeout",
  "failed"
];

// src/fallback.ts
var SuperAppError = class extends Error {
  constructor(code, message) {
    super(message ?? code);
    this.name = "SuperAppError";
    this.code = code;
  }
};
function makeError(code, message) {
  return new SuperAppError(code, message);
}
var hasDom = typeof window !== "undefined" && typeof document !== "undefined";
var cameraAvailable = hasDom;
function webCamera(options = {}) {
  if (!cameraAvailable) return Promise.reject(makeError("not_supported", "\u041D\u0435\u0442 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430"));
  const quality = Math.min(Math.max(Number(options.quality) || 80, 10), 100) / 100;
  const maxWidth = Math.min(Number(options.width) || 1600, 4096);
  const capture = options.source === "camera" || options.source === void 0;
  return pickWithInput({ accept: "image/*", capture }).then(([file]) => toPhoto(file, maxWidth, quality));
}
var fileAvailable = hasDom;
function webPickFiles(options = {}) {
  if (!fileAvailable) return Promise.reject(makeError("not_supported", "\u041D\u0435\u0442 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430"));
  const accept = (Array.isArray(options.types) ? options.types : []).filter((t) => typeof t === "string").join(",");
  return pickWithInput({ accept, multiple: !!options.multiple });
}
function pickWithInput(opts) {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    if (opts.accept) input.accept = opts.accept;
    input.multiple = !!opts.multiple;
    if (opts.capture) input.setAttribute("capture", "environment");
    input.style.cssText = "position:fixed;left:-9999px;width:1px;height:1px;opacity:0";
    let done = false;
    const finish = (files) => {
      if (done) return;
      done = true;
      window.removeEventListener("focus", onFocus);
      input.remove();
      if (files.length) resolve(files);
      else reject(makeError("cancelled", "\u041E\u0442\u043C\u0435\u043D\u0435\u043D\u043E \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0435\u043C"));
    };
    const chosen = () => Array.from(input.files ?? []);
    const onFocus = () => setTimeout(() => finish(chosen()), 1e3);
    input.addEventListener("change", () => finish(chosen()));
    input.addEventListener("cancel", () => finish([]));
    document.body.appendChild(input);
    setTimeout(() => window.addEventListener("focus", onFocus), 0);
    input.click();
  });
}
async function toPhoto(file, maxWidth, quality) {
  if (!file.type.startsWith("image/")) throw makeError("failed", "\u042D\u0442\u043E \u043D\u0435 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { dataUrl: await readDataUrl(file), format: file.type.split("/")[1] ?? "jpeg" };
  }
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { dataUrl: canvas.toDataURL("image/jpeg", quality), format: "jpeg" };
}
function readDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(makeError("failed", "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C \u0444\u0430\u0439\u043B"));
    reader.readAsDataURL(file);
  });
}
var geolocationAvailable = hasDom && "geolocation" in navigator;
function webGeolocation(options = {}) {
  if (!geolocationAvailable) return Promise.reject(makeError("not_supported", "\u0413\u0435\u043E\u043B\u043E\u043A\u0430\u0446\u0438\u044F \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u0432 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435"));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        timestamp: pos.timestamp
      }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) reject(makeError("denied", "\u041D\u0435\u0442 \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u044F \u043D\u0430 \u0433\u0435\u043E\u043B\u043E\u043A\u0430\u0446\u0438\u044E"));
        else if (err.code === err.TIMEOUT) reject(makeError("timeout", "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u0438\u0442\u044C \u043C\u0435\u0441\u0442\u043E"));
        else reject(makeError("unavailable", "\u0413\u0435\u043E\u043B\u043E\u043A\u0430\u0446\u0438\u044F \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430"));
      },
      {
        enableHighAccuracy: options.highAccuracy ?? true,
        timeout: Math.min(Number(options.timeout) || 15e3, 6e4)
      }
    );
  });
}
var scannerAvailable = hasDom && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;
async function webScanner(options = {}) {
  if (!scannerAvailable) throw makeError("not_supported", "\u0421\u043A\u0430\u043D\u0435\u0440 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u0432 \u044D\u0442\u043E\u043C \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435");
  const Detector = window.BarcodeDetector;
  const formats = await Detector.getSupportedFormats?.() ?? [];
  if (!formats.length) throw makeError("not_supported", "\u0421\u043A\u0430\u043D\u0435\u0440 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u0432 \u044D\u0442\u043E\u043C \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435");
  const detector = new Detector({ formats });
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
  } catch (e) {
    if (e?.name === "NotAllowedError" || e?.name === "SecurityError") throw makeError("denied", "\u041D\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u0430 \u043A \u043A\u0430\u043C\u0435\u0440\u0435");
    throw makeError("unavailable", "\u041A\u0430\u043C\u0435\u0440\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430");
  }
  const overlay = document.createElement("div");
  overlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;font:16px system-ui,sans-serif;color:#fff";
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  video.style.cssText = "width:100%;height:100%;object-fit:cover";
  const hint = document.createElement("div");
  hint.textContent = String(options.instructions ?? "\u041D\u0430\u0432\u0435\u0434\u0438\u0442\u0435 \u043A\u0430\u043C\u0435\u0440\u0443 \u043D\u0430 \u0448\u0442\u0440\u0438\u0445\u043A\u043E\u0434 \u0438\u043B\u0438 QR-\u043A\u043E\u0434").slice(0, 120);
  hint.style.cssText = "position:absolute;top:max(24px,env(safe-area-inset-top));left:16px;right:16px;text-align:center;text-shadow:0 1px 3px #000";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "\u041E\u0442\u043C\u0435\u043D\u0430";
  cancel.style.cssText = "position:absolute;bottom:max(24px,env(safe-area-inset-bottom));padding:12px 32px;border:0;border-radius:999px;background:rgba(255,255,255,.9);color:#000;font:inherit";
  overlay.append(video, hint, cancel);
  document.body.appendChild(overlay);
  return new Promise((resolve, reject) => {
    let stopped = false;
    const stop = () => {
      stopped = true;
      stream.getTracks().forEach((t) => t.stop());
      overlay.remove();
    };
    cancel.addEventListener("click", () => {
      stop();
      reject(makeError("cancelled", "\u0421\u043A\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E"));
    });
    const tick = async () => {
      if (stopped) return;
      try {
        if (video.readyState >= 2) {
          const [code] = await detector.detect(video);
          if (code && !stopped) {
            stop();
            resolve({ text: code.rawValue, format: String(code.format).toUpperCase() });
            return;
          }
        }
      } catch {
      }
      setTimeout(tick, 150);
    };
    video.play().then(tick, () => {
      stop();
      reject(makeError("unavailable", "\u041A\u0430\u043C\u0435\u0440\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430"));
    });
  });
}
var shareAvailable = hasDom && typeof navigator.share === "function";
async function webShare(options = {}) {
  if (!shareAvailable) throw makeError("not_supported", "\u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u043D\u0435 \u0443\u043C\u0435\u0435\u0442 \xAB\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F\xBB");
  try {
    await navigator.share({ title: options.title, text: options.text, url: options.url });
  } catch (e) {
    if (e?.name === "AbortError") throw makeError("cancelled", "\u041E\u0442\u043C\u0435\u043D\u0435\u043D\u043E \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0435\u043C");
    if (e?.name === "NotAllowedError") throw makeError("denied", "\u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u043D\u0435 \u0440\u0430\u0437\u0440\u0435\u0448\u0438\u043B \xAB\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F\xBB");
    throw makeError("failed", e?.message ?? "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F");
  }
}
var darkQuery = hasDom && typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
var themeAvailable = hasDom;
function webTheme() {
  return Promise.resolve({ scheme: darkQuery?.matches ? "dark" : "light" });
}
function onWebTheme(fn) {
  if (!darkQuery) return () => {
  };
  const handler = (e) => fn({ scheme: e.matches ? "dark" : "light" });
  darkQuery.addEventListener("change", handler);
  return () => darkQuery.removeEventListener("change", handler);
}
var networkAvailable = hasDom && "onLine" in navigator;
function webNetwork() {
  const connected = navigator.onLine;
  return { connected, type: connected ? "unknown" : "none" };
}
function webNetworkStatus() {
  if (!networkAvailable) return Promise.reject(makeError("not_supported", "\u041D\u0435\u0442 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430"));
  return Promise.resolve(webNetwork());
}
function onWebNetwork(fn) {
  if (!networkAvailable) return () => {
  };
  const handler = () => fn(webNetwork());
  window.addEventListener("online", handler);
  window.addEventListener("offline", handler);
  return () => {
    window.removeEventListener("online", handler);
    window.removeEventListener("offline", handler);
  };
}
var saveAvailable = hasDom;
function webSaveFile(options) {
  if (!saveAvailable) return Promise.reject(makeError("not_supported", "\u041D\u0435\u0442 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430"));
  if (!options?.dataUrl) return Promise.reject(makeError("failed", "\u041D\u0435\u0442 \u0444\u0430\u0439\u043B\u0430"));
  const comma = options.dataUrl.indexOf(",");
  const type = /^data:([^;,]*)/.exec(options.dataUrl)?.[1] || "application/octet-stream";
  const binary = atob(options.dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const href = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement("a");
  a.href = href;
  a.download = options.name || "file";
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 6e4);
  return Promise.resolve();
}
var browserAvailable = hasDom;
function webOpenBrowser(options) {
  if (!browserAvailable) return Promise.reject(makeError("not_supported", "\u041D\u0435\u0442 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430"));
  let url;
  try {
    url = new URL(options?.url ?? "");
  } catch {
    return Promise.reject(makeError("failed", "\u0421\u0441\u044B\u043B\u043A\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C https"));
  }
  if (url.protocol !== "https:") return Promise.reject(makeError("failed", "\u0421\u0441\u044B\u043B\u043A\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C https"));
  window.open(url.href, "_blank", "noopener");
  return Promise.resolve();
}

// src/index.ts
var VERSION = "1.10.0";
var errorCodes = new Set(ERROR_CODES);
function isSuperAppError(e, code) {
  const raw = e instanceof Error ? e.code : void 0;
  const ok = e instanceof SuperAppError || typeof raw === "string" && errorCodes.has(raw);
  if (!ok || code === void 0) return ok;
  const actual = e.code;
  return typeof code === "string" ? actual === code : code.includes(actual);
}
function toFile(picked) {
  const comma = picked.dataUrl.indexOf(",");
  const binary = atob(picked.dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], picked.name, { type: picked.type });
}
function blobDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(makeError("failed", "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C \u0444\u0430\u0439\u043B"));
    reader.readAsDataURL(blob);
  });
}
function nativeBridge() {
  if (typeof window === "undefined") return null;
  const w = window;
  const ios = w.webkit?.messageHandlers?.superapp;
  if (ios && typeof ios.postMessage === "function") return { postMessage: (json) => ios.postMessage(json) };
  const android = w.SuperAppNativeAndroid;
  if (android && typeof android.postMessage === "function") return { postMessage: (json) => android.postMessage(json) };
  return null;
}
var native = nativeBridge();
var inFrame = typeof window !== "undefined" && window.parent !== window;
var inShell = !!native || inFrame;
var seq = 0;
var pending = /* @__PURE__ */ new Map();
var listeners = /* @__PURE__ */ new Map();
function receive(msg) {
  if (!msg || typeof msg !== "object") return;
  if (msg.type === "superapp:result") {
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.error) p.reject(makeError(msg.error.code ?? "failed", msg.error.message));
    else p.resolve(msg.result);
  } else if (msg.type === "superapp:event" && typeof msg.name === "string") {
    const data = msg.data;
    listeners.get(msg.name)?.forEach((fn) => {
      try {
        fn(data);
      } catch (err) {
        console.error("[superapp]", err);
      }
    });
  }
}
function send(msg) {
  if (native) {
    native.postMessage(JSON.stringify(msg));
    return;
  }
  window.parent.postMessage(msg, "*");
}
if (native) {
  Object.defineProperty(window, "__superappReceive", {
    value: (json) => {
      try {
        receive(JSON.parse(json));
      } catch (err) {
        console.error("[superapp]", err);
      }
    },
    configurable: false,
    enumerable: false,
    writable: false
  });
} else if (inFrame) {
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent) return;
    receive(e.data);
  });
}
function call(method, args, { timeout = 12e4 } = {}) {
  if (!inShell) return Promise.reject(makeError("not_in_superapp", "\u0421\u0430\u0439\u0442 \u043E\u0442\u043A\u0440\u044B\u0442 \u043D\u0435 \u0432\u043D\u0443\u0442\u0440\u0438 SuperApp"));
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(makeError("timeout", "SuperApp \u043D\u0435 \u043E\u0442\u0432\u0435\u0442\u0438\u043B"));
    }, timeout);
    pending.set(id, { resolve, reject, timer });
    send({ type: "superapp:call", id, method, args });
  });
}
function on(name, fn) {
  if (!listeners.has(name)) listeners.set(name, /* @__PURE__ */ new Set());
  listeners.get(name).add(fn);
  ready();
  return () => listeners.get(name)?.delete(fn);
}
var readySent = false;
function ready() {
  if (!inShell || readySent) return;
  readySent = true;
  send({ type: "superapp:ready", version: VERSION });
}
var known;
var loading;
function capabilities() {
  loading ?? (loading = inShell ? call("app.capabilities", {}, { timeout: 5e3 }).catch(() => null) : Promise.resolve(null));
  return loading.then((caps) => {
    known = caps;
    return caps;
  });
}
if (inShell) capabilities();
var webFallback = {
  "camera.take": cameraAvailable,
  "geolocation.current": geolocationAvailable,
  "scanner.scan": scannerAvailable,
  "share.open": shareAvailable,
  "file.pick": fileAvailable,
  "theme.get": themeAvailable,
  "network.status": networkAvailable,
  "file.save": saveAvailable,
  "browser.open": browserAvailable
};
var webOnlyOutsideApp = ["file.save", "browser.open"];
function hasWebFallback(method) {
  return !!webFallback[method] && !(native && webOnlyOutsideApp.includes(method));
}
var nativeOnly = [
  "camera.take",
  "geolocation.current",
  "scanner.scan",
  "push.status",
  "file.pick",
  "app.openSettings",
  "file.save",
  "browser.open",
  "screen.secure"
];
var sinceCapabilities = [
  "app.capabilities",
  "share.open",
  "file.pick",
  "theme.get",
  "app.openSettings",
  "network.status",
  "file.save",
  "browser.open",
  "screen.secure",
  "storage.get",
  "storage.set"
];
async function supports(method) {
  if (hasWebFallback(method)) return true;
  const caps = await capabilities();
  if (caps) return caps.methods.includes(method);
  if (!inShell) return false;
  return !sinceCapabilities.includes(method) && (!!native || !nativeOnly.includes(method));
}
function withFallback(method, args, web, map = (result) => result) {
  const hasWeb = hasWebFallback(method);
  if (!inShell || known && !known.methods.includes(method)) {
    if (hasWeb) return web(args);
    return Promise.reject(inShell ? makeError("not_supported", "\u041D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E \u0437\u0434\u0435\u0441\u044C") : makeError("not_in_superapp", "\u0421\u0430\u0439\u0442 \u043E\u0442\u043A\u0440\u044B\u0442 \u043D\u0435 \u0432\u043D\u0443\u0442\u0440\u0438 SuperApp"));
  }
  return call(method, args).then(map, (e) => {
    if (hasWeb && isSuperAppError(e, "not_supported")) return web(args);
    throw e;
  });
}
var superapp = {
  VERSION,
  /** Сайт открыт внутри супер-аппа */
  inShell,
  /**
   * Сайт открыт в WebView мобильного супер-аппа: вход там — только по SSO без формы
   * (`prompt=none`), а при `login_required` — `superapp.user.loginRequired()`.
   */
  native: !!native,
  call,
  on,
  ready,
  capabilities,
  supports,
  /** То же, что `isSuperAppError` */
  isError: isSuperAppError,
  /** Закрыть мини-приложение и вернуться на главную супер-аппа */
  close: () => call("app.close"),
  /**
   * Настройки супер-аппа в телефоне — после `denied`, чтобы пользователь сам включил камеру,
   * геолокацию или уведомления. Только в мобильном приложении
   */
  openSettings: () => call("app.openSettings"),
  /** Платформа супер-аппа: ios | android | web */
  platform: () => call("platform.info"),
  user: {
    /** Кто вошёл в супер-апп (если приложению разрешено) */
    get: () => call("user.get"),
    /**
     * Войти не получилось (в WebView супер-аппа — `login_required` на `prompt=none`):
     * супер-апп заново передаст свою сессию и откроет приложение снова
     */
    loginRequired: () => call("auth.loginRequired")
  },
  geolocation: {
    /** Текущие координаты */
    current: (options) => withFallback("geolocation.current", options, webGeolocation)
  },
  camera: {
    /**
     * Сделать фото ('camera'), выбрать из галереи ('photos') или спросить ('prompt').
     * Вызывайте прямо из обработчика нажатия: в вебе это выбор файла браузера.
     */
    take: (options) => withFallback("camera.take", options, webCamera)
  },
  scanner: {
    /** Отсканировать штрихкод или QR-код */
    scan: (options) => withFallback("scanner.scan", options, webScanner)
  },
  push: {
    /** Разрешены ли уведомления у супер-аппа */
    status: () => call("push.status")
  },
  /**
   * Системное окно «Поделиться»: текст и/или ссылка. В мобильном приложении — нативное
   * окно, в вебе — `navigator.share` (вызывайте прямо из обработчика нажатия).
   * Закрыл без выбора — `cancelled`.
   */
  share: (options) => withFallback("share.open", options, webShare),
  file: {
    /**
     * Выбрать файлы (фото, PDF, документы) — системное окно выбора файла. Результат —
     * обычные `File`, как из `<input type="file">`: сразу в `FormData`. Вне мобильного
     * приложения — выбор файла браузера (вызывайте прямо из обработчика нажатия).
     * Закрыл без выбора — `cancelled`.
     *
     *   const files = await superapp.file.pick({ types: ['image/*', 'application/pdf'], multiple: true })
     */
    pick: (options) => withFallback("file.pick", options, webPickFiles, (list) => list.map(toFile)),
    /**
     * Сохранить файл на телефон (чек, договор, фото): системное окно — «Сохранить в Файлы»,
     * загрузки, мессенджер. Вне мобильного приложения — скачивание браузера. До 20 МБ.
     * Закрыл без выбора — `cancelled`.
     *
     *   const pdf = await (await fetch('/api/check/42.pdf')).blob()
     *   await superapp.file.save(pdf, 'check-42.pdf')
     */
    save: async (data, name) => {
      const fileName = name || (typeof File !== "undefined" && data instanceof File ? data.name : "") || "file";
      return withFallback("file.save", { name: fileName, dataUrl: await blobDataUrl(data) }, webSaveFile);
    }
  },
  screen: {
    /**
     * Запретить (`true`) или разрешить (`false`) скриншоты и запись экрана — на время экрана
     * с секретом (QR оплаты, код). Только в мобильном приложении: Android — скриншот чёрный,
     * iOS — в переключателе приложений содержимое скрыто. Супер-апп снимает запрет сам, когда
     * мини-приложение закрыли или скрыли
     */
    secure: (enabled) => call("screen.secure", { enabled })
  },
  storage: {
    /**
     * Значение, сохранённое `setSecureValue` (null — нет). Хранится в супер-аппе отдельно для
     * мини-приложения и пользователя: не пропадает при очистке данных сайта, другому
     * сотруднику на том же телефоне не видно. Ключ — латиница, цифры, `.`, `_`, `-`.
     *
     *   const token = await superapp.storage.getSecureValue('device.token')
     */
    getSecureValue: async (key) => (await call("storage.get", { key })).value,
    /**
     * Сохранить строку по ключу (до 64 КБ); null — удалить. Объекты — через JSON.stringify.
     *
     *   await superapp.storage.setSecureValue('device.token', token)
     */
    setSecureValue: (key, value) => call("storage.set", { key, value })
  },
  network: {
    /** Есть ли сеть и какая: wifi, cellular, none, unknown */
    status: () => withFallback("network.status", void 0, webNetworkStatus),
    /** Смена сети. Возвращает функцию отписки */
    onChange: onNetworkChange
  },
  browser: {
    /**
     * Открыть https-ссылку в браузере поверх супер-аппа (оплата, договор, внешний сайт).
     * `mode`: 'system' (по умолчанию), 'inapp', 'external'. Вне мобильного приложения — новая
     * вкладка (вызывайте прямо из обработчика нажатия). Промис — когда браузер открыт;
     * когда его закроют — `superapp.browser.onClose`.
     */
    open: (url, options) => withFallback("browser.open", { ...options, url }, webOpenBrowser),
    /** Пользователь закрыл браузер (кроме 'external'). Возвращает функцию отписки */
    onClose: (fn) => on("browserClosed", () => fn())
  },
  theme: {
    /**
     * Тема супер-аппа: `scheme` ('light' | 'dark') и `colors`. Вне супер-аппа — тема
     * системы, без `colors`.
     */
    get: getTheme,
    /** Смена темы. Возвращает функцию отписки */
    onChange: onThemeChange,
    /**
     * Применить тему к странице и следить за сменой: `data-superapp-theme="dark"`,
     * `color-scheme` и CSS-переменные `--superapp-primary`, `--superapp-background`,
     * `--superapp-surface`, `--superapp-text`, `--superapp-text-muted`, `--superapp-border`
     * на `<html>` (или на `target`). Возвращает функцию отписки.
     *
     *   superapp.theme.apply()
     *   // .btn { background: var(--superapp-primary, #e61771) }
     *   // [data-superapp-theme="dark"] .card { … }
     */
    apply: applyTheme
  }
};
var THEME_VARS = {
  primary: "--superapp-primary",
  background: "--superapp-background",
  surface: "--superapp-surface",
  text: "--superapp-text",
  textMuted: "--superapp-text-muted",
  border: "--superapp-border"
};
function getTheme() {
  return withFallback("theme.get", void 0, webTheme);
}
function onNetworkChange(fn) {
  if (!inShell) return onWebNetwork(fn);
  let stopped = false;
  let offWeb;
  const off = on("network", fn);
  capabilities().then((caps) => {
    if (!stopped && !caps?.events.includes("network")) offWeb = onWebNetwork(fn);
  }, () => {
  });
  return () => {
    stopped = true;
    off();
    offWeb?.();
  };
}
function onThemeChange(fn) {
  return inShell ? on("theme", fn) : onWebTheme(fn);
}
function setTheme(target, theme) {
  target.dataset.superappTheme = theme.scheme;
  target.style.colorScheme = theme.scheme;
  for (const key of Object.keys(THEME_VARS)) {
    const value = theme.colors?.[key];
    if (value) target.style.setProperty(THEME_VARS[key], value);
    else target.style.removeProperty(THEME_VARS[key]);
  }
}
function applyTheme(target) {
  if (typeof document === "undefined") return () => {
  };
  const el = target ?? document.documentElement;
  let changed = false;
  const off = onThemeChange((theme) => {
    changed = true;
    setTheme(el, theme);
  });
  getTheme().then((theme) => !changed && setTheme(el, theme), () => {
  });
  return off;
}
var index_default = superapp;
export {
  ERROR_CODES,
  EVENTS,
  PROTOCOL,
  SuperAppError,
  VERSION,
  call,
  capabilities,
  index_default as default,
  isSuperAppError,
  on,
  ready,
  superapp,
  supports
};
