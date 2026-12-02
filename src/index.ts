/**
 * SuperApp SDK для мини-приложений: вызов нативных возможностей супер-аппа
 * (камера, геолокация, сканер, «Поделиться», пуши) из сайта, открытого внутри него — в отдельном
 * WebView мобильного приложения или в iframe веб-версии.
 *
 * Камера, геолокация и сканер работают везде: где супер-апп их не даёт (веб-версия,
 * обычный браузер), SDK сам берёт веб-вариант с результатом той же формы.
 * Что доступно здесь — `superapp.supports(method)`.
 *
 * Контракт (методы, события, коды ошибок) — `./contract.ts`, общий с супер-аппом.
 */

import {
  ERROR_CODES,
  type BrowserOptions,
  type Capabilities,
  type CameraOptions,
  type ErrorCode,
  type Events,
  type FileOptions,
  type GeolocationOptions,
  type MethodArgs,
  type MethodName,
  type MethodResult,
  type NetworkStatus,
  type PermissionState,
  type Photo,
  type PickedFile,
  type PlatformInfo,
  type Position,
  type ScanOptions,
  type ScanResult,
  type ShareOptions,
  type Theme,
  type ThemeColors,
  type User
} from './contract'
import {
  browserAvailable,
  cameraAvailable,
  fileAvailable,
  geolocationAvailable,
  makeError,
  networkAvailable,
  onWebNetwork,
  onWebTheme,
  saveAvailable,
  scannerAvailable,
  shareAvailable,
  themeAvailable,
  webCamera,
  webGeolocation,
  webNetworkStatus,
  webOpenBrowser,
  webPickFiles,
  webSaveFile,
  webScanner,
  webShare,
  webTheme,
  SuperAppError
} from './fallback'

export * from './contract'
export { SuperAppError }

export const VERSION = '1.10.0'

const errorCodes = new Set<string>(ERROR_CODES)

/**
 * Ошибка от SDK (с `code` из контракта), при `code` — ещё и с этим кодом (одним из них).
 * Для `catch`: TypeScript не знает, чем отклонён промис, а после проверки `e.code` —
 * уже `ErrorCode` с подсказками.
 *
 *   } catch (e) {
 *     if (isSuperAppError(e, 'cancelled')) return
 *     if (isSuperAppError(e, ['denied', 'not_supported'])) showManualInput()
 *   }
 *
 * Узнаёт и ошибки другой копии SDK (две версии в одном бандле): по коду, не только
 * по `instanceof`.
 */
export function isSuperAppError(e: unknown, code?: ErrorCode | readonly ErrorCode[]): e is SuperAppError {
  const raw = e instanceof Error ? (e as Error & { code?: unknown }).code : undefined
  const ok = e instanceof SuperAppError || (typeof raw === 'string' && errorCodes.has(raw))
  if (!ok || code === undefined) return ok
  const actual = (e as SuperAppError).code
  return typeof code === 'string' ? actual === code : code.includes(actual)
}

/** Файл из супер-аппа (data URL по мосту) → обычный `File`, как из `<input type="file">`. */
function toFile(picked: PickedFile): File {
  const comma = picked.dataUrl.indexOf(',')
  const binary = atob(picked.dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new File([bytes], picked.name, { type: picked.type })
}

/** Blob/File → data URL: по мосту файл идёт строкой */
function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(makeError('failed', 'Не удалось прочитать файл'))
    reader.readAsDataURL(blob)
  })
}

/** Мост мобильного приложения: WebView мини-приложения (MiniAppWebViewPlugin оболочки). */
interface NativeBridge {
  postMessage: (json: string) => void
}

function nativeBridge(): NativeBridge | null {
  if (typeof window === 'undefined') return null
  const w = window as any
  // iOS: WKScriptMessageHandler `superapp`
  const ios = w.webkit?.messageHandlers?.superapp
  if (ios && typeof ios.postMessage === 'function') return { postMessage: json => ios.postMessage(json) }
  // Android: WebMessageListener `SuperAppNativeAndroid`
  const android = w.SuperAppNativeAndroid
  if (android && typeof android.postMessage === 'function') return { postMessage: json => android.postMessage(json) }
  return null
}

const native = nativeBridge()
const inFrame = typeof window !== 'undefined' && window.parent !== window
const inShell = !!native || inFrame

let seq = 0
const pending = new Map<number, { resolve: (v: any) => void, reject: (e: SuperAppError) => void, timer: ReturnType<typeof setTimeout> }>()
const listeners = new Map<string, Set<(data: any) => void>>()

function receive(msg: any) {
  if (!msg || typeof msg !== 'object') return

  if (msg.type === 'superapp:result') {
    const p = pending.get(msg.id)
    if (!p) return
    pending.delete(msg.id)
    clearTimeout(p.timer)
    if (msg.error) p.reject(makeError(msg.error.code ?? 'failed', msg.error.message))
    else p.resolve(msg.result)
  } else if (msg.type === 'superapp:event' && typeof msg.name === 'string') {
    const data = msg.data
    listeners.get(msg.name)?.forEach((fn) => {
      try {
        fn(data)
      } catch (err) {
        console.error('[superapp]', err)
      }
    })
  }
}

/** Отправить супер-аппу: в нативный мост или родительскому окну. */
function send(msg: Record<string, unknown>) {
  if (native) {
    native.postMessage(JSON.stringify(msg))
    return
  }
  // Адрес супер-аппа заранее неизвестен (веб-версия на своём домене) —
  // в запросе нет секретов; отвечает супер-апп строго на домен этого сайта
  window.parent.postMessage(msg, '*')
}

if (native) {
  // Ответы и события нативный WebView передаёт строкой JSON — только странице мини-приложения
  Object.defineProperty(window, '__superappReceive', {
    value: (json: string) => {
      try {
        receive(JSON.parse(json))
      } catch (err) {
        console.error('[superapp]', err)
      }
    },
    configurable: false,
    enumerable: false,
    writable: false
  })
} else if (inFrame) {
  window.addEventListener('message', (e: MessageEvent) => {
    // Отвечает только родительское окно — супер-апп
    if (e.source !== window.parent) return
    receive(e.data)
  })
}

/** Низкоуровневый вызов метода супер-аппа (без веб-вариантов). */
export function call<M extends MethodName>(method: M, args?: MethodArgs<M>, options?: { timeout?: number }): Promise<MethodResult<M>>
export function call<T = unknown>(method: string, args?: unknown, options?: { timeout?: number }): Promise<T>
export function call(method: string, args?: unknown, { timeout = 120_000 } = {}): Promise<unknown> {
  if (!inShell) return Promise.reject(makeError('not_in_superapp', 'Сайт открыт не внутри SuperApp'))
  const id = ++seq
  return new Promise((resolve, reject) => {
    // Камера и сканер ждут пользователя, поэтому таймаут большой
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(makeError('timeout', 'SuperApp не ответил'))
    }, timeout)
    pending.set(id, { resolve, reject, timer })
    send({ type: 'superapp:call', id, method, args })
  })
}

/** Подписка на события супер-аппа. Возвращает функцию отписки. */
export function on<K extends keyof Events>(name: K, fn: (data: Events[K]) => void): () => void {
  if (!listeners.has(name)) listeners.set(name, new Set())
  listeners.get(name)!.add(fn)
  ready()
  return () => listeners.get(name)?.delete(fn)
}

let readySent = false
/**
 * Сообщить супер-аппу, что SDK готов принимать события. Вызывается само при первой
 * подписке; вызовите вручную, если подписываетесь позже, чем грузится страница.
 */
export function ready() {
  if (!inShell || readySent) return
  readySent = true
  send({ type: 'superapp:ready', version: VERSION })
}

// ---------------------------------------------------------------------------
// Возможности супер-аппа
// ---------------------------------------------------------------------------

/** undefined — ещё не знаем; null — супер-аппа нет или он старый (нет app.capabilities) */
let known: Capabilities | null | undefined
let loading: Promise<Capabilities | null> | undefined

/**
 * Что умеет супер-апп, в котором открыт сайт: платформа, доступные методы и события,
 * доступные возможности. `null` — сайт не в супер-аппе или супер-апп старой версии.
 */
export function capabilities(): Promise<Capabilities | null> {
  loading ??= inShell
    ? call('app.capabilities', {} as MethodArgs<'app.capabilities'>, { timeout: 5000 }).catch(() => null)
    : Promise.resolve(null)
  return loading.then((caps) => {
    known = caps
    return caps
  })
}

// Спрашиваем сразу: к нажатию на кнопку ответ уже есть, и веб-вариант
// откроется синхронно — браузер пускает выбор файла только по действию пользователя
if (inShell) capabilities()

const webFallback: Partial<Record<MethodName, boolean>> = {
  'camera.take': cameraAvailable,
  'geolocation.current': geolocationAvailable,
  'scanner.scan': scannerAvailable,
  'share.open': shareAvailable,
  'file.pick': fileAvailable,
  'theme.get': themeAvailable,
  'network.status': networkAvailable,
  'file.save': saveAvailable,
  'browser.open': browserAvailable
}

/**
 * Веб-вариант, который в WebView мобильного супер-аппа не работает: скачивание и новая вкладка
 * там ничего не делают. Не разрешён или нет в этой версии супер-аппа — ошибка, а не тишина.
 */
const webOnlyOutsideApp: MethodName[] = ['file.save', 'browser.open']

/** Есть ли здесь веб-вариант метода */
function hasWebFallback(method: MethodName): boolean {
  return !!webFallback[method] && !(native && webOnlyOutsideApp.includes(method))
}

/** Без супер-аппа веб-версии старого образца: только нативные методы недоступны. */
const nativeOnly: MethodName[] = [
  'camera.take', 'geolocation.current', 'scanner.scan', 'push.status', 'file.pick',
  'app.openSettings', 'file.save', 'browser.open', 'screen.secure'
]
/** Методы, которых нет у супер-аппа, не сообщающего возможности (до SDK 1.2) */
const sinceCapabilities: MethodName[] = [
  'app.capabilities', 'share.open', 'file.pick', 'theme.get',
  'app.openSettings', 'network.status', 'file.save', 'browser.open', 'screen.secure',
  'storage.get', 'storage.set'
]

/** Сработает ли метод здесь — через супер-апп или веб-вариант SDK. */
export async function supports(method: MethodName): Promise<boolean> {
  if (hasWebFallback(method)) return true
  const caps = await capabilities()
  if (caps) return caps.methods.includes(method)
  if (!inShell) return false
  // Супер-апп старой версии: методы до 1.2 есть, нативные — только в мобильном приложении
  return !sinceCapabilities.includes(method) && (!!native || !nativeOnly.includes(method))
}

/**
 * Вызов с веб-вариантом. Решение принимается синхронно, пока жив жест пользователя:
 * не в супер-аппе или супер-апп сказал, что метода здесь нет, — сразу веб-вариант.
 */
function withFallback<M extends MethodName, R = MethodResult<M>>(
  method: M,
  args: MethodArgs<M> | undefined,
  web: (args?: MethodArgs<M>) => Promise<R>,
  /** Ответ супер-аппа → то, что отдаёт веб-вариант (например, data URL → File) */
  map: (result: MethodResult<M>) => R = result => result as unknown as R
): Promise<R> {
  const hasWeb = hasWebFallback(method)
  if (!inShell || (known && !known.methods.includes(method))) {
    if (hasWeb) return web(args)
    return Promise.reject(inShell
      ? makeError('not_supported', 'Недоступно здесь')
      : makeError('not_in_superapp', 'Сайт открыт не внутри SuperApp'))
  }
  return call(method, args).then(map, (e: unknown) => {
    // Старый супер-апп (возможностей не сообщает) в веб-версии
    if (hasWeb && isSuperAppError(e, 'not_supported')) return web(args)
    throw e
  })
}

export const superapp = {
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
  close: () => call('app.close'),

  /**
   * Настройки супер-аппа в телефоне — после `denied`, чтобы пользователь сам включил камеру,
   * геолокацию или уведомления. Только в мобильном приложении
   */
  openSettings: () => call('app.openSettings'),

  /** Платформа супер-аппа: ios | android | web */
  platform: (): Promise<PlatformInfo> => call('platform.info'),

  user: {
    /** Кто вошёл в супер-апп (если приложению разрешено) */
    get: (): Promise<User | null> => call('user.get'),
    /**
     * Войти не получилось (в WebView супер-аппа — `login_required` на `prompt=none`):
     * супер-апп заново передаст свою сессию и откроет приложение снова
     */
    loginRequired: () => call('auth.loginRequired')
  },

  geolocation: {
    /** Текущие координаты */
    current: (options?: GeolocationOptions): Promise<Position> =>
      withFallback('geolocation.current', options, webGeolocation)
  },

  camera: {
    /**
     * Сделать фото ('camera'), выбрать из галереи ('photos') или спросить ('prompt').
     * Вызывайте прямо из обработчика нажатия: в вебе это выбор файла браузера.
     */
    take: (options?: CameraOptions): Promise<Photo> =>
      withFallback('camera.take', options, webCamera)
  },

  scanner: {
    /** Отсканировать штрихкод или QR-код */
    scan: (options?: ScanOptions): Promise<ScanResult> =>
      withFallback('scanner.scan', options, webScanner)
  },

  push: {
    /** Разрешены ли уведомления у супер-аппа */
    status: (): Promise<{ permission: PermissionState }> => call('push.status')
  },

  /**
   * Системное окно «Поделиться»: текст и/или ссылка. В мобильном приложении — нативное
   * окно, в вебе — `navigator.share` (вызывайте прямо из обработчика нажатия).
   * Закрыл без выбора — `cancelled`.
   */
  share: (options: ShareOptions): Promise<void> => withFallback('share.open', options, webShare),

  file: {
    /**
     * Выбрать файлы (фото, PDF, документы) — системное окно выбора файла. Результат —
     * обычные `File`, как из `<input type="file">`: сразу в `FormData`. Вне мобильного
     * приложения — выбор файла браузера (вызывайте прямо из обработчика нажатия).
     * Закрыл без выбора — `cancelled`.
     *
     *   const files = await superapp.file.pick({ types: ['image/*', 'application/pdf'], multiple: true })
     */
    pick: (options?: FileOptions): Promise<File[]> =>
      withFallback('file.pick', options, webPickFiles, list => list.map(toFile)),
    /**
     * Сохранить файл на телефон (чек, договор, фото): системное окно — «Сохранить в Файлы»,
     * загрузки, мессенджер. Вне мобильного приложения — скачивание браузера. До 20 МБ.
     * Закрыл без выбора — `cancelled`.
     *
     *   const pdf = await (await fetch('/api/check/42.pdf')).blob()
     *   await superapp.file.save(pdf, 'check-42.pdf')
     */
    save: async (data: Blob, name?: string): Promise<void> => {
      const fileName = name || (typeof File !== 'undefined' && data instanceof File ? data.name : '') || 'file'
      return withFallback('file.save', { name: fileName, dataUrl: await blobDataUrl(data) }, webSaveFile)
    }
  },

  screen: {
    /**
     * Запретить (`true`) или разрешить (`false`) скриншоты и запись экрана — на время экрана
     * с секретом (QR оплаты, код). Только в мобильном приложении: Android — скриншот чёрный,
     * iOS — в переключателе приложений содержимое скрыто. Супер-апп снимает запрет сам, когда
     * мини-приложение закрыли или скрыли
     */
    secure: (enabled: boolean): Promise<void> => call('screen.secure', { enabled })
  },

  storage: {
    /**
     * Значение, сохранённое `setSecureValue` (null — нет). Хранится в супер-аппе отдельно для
     * мини-приложения и пользователя: не пропадает при очистке данных сайта, другому
     * сотруднику на том же телефоне не видно. Ключ — латиница, цифры, `.`, `_`, `-`.
     *
     *   const token = await superapp.storage.getSecureValue('device.token')
     */
    getSecureValue: async (key: string): Promise<string | null> =>
      (await call('storage.get', { key })).value,
    /**
     * Сохранить строку по ключу (до 64 КБ); null — удалить. Объекты — через JSON.stringify.
     *
     *   await superapp.storage.setSecureValue('device.token', token)
     */
    setSecureValue: (key: string, value: string | null): Promise<void> =>
      call('storage.set', { key, value })
  },

  network: {
    /** Есть ли сеть и какая: wifi, cellular, none, unknown */
    status: (): Promise<NetworkStatus> => withFallback('network.status', undefined, webNetworkStatus),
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
    open: (url: string, options?: Omit<BrowserOptions, 'url'>): Promise<void> =>
      withFallback('browser.open', { ...options, url }, webOpenBrowser),
    /** Пользователь закрыл браузер (кроме 'external'). Возвращает функцию отписки */
    onClose: (fn: () => void): (() => void) => on('browserClosed', () => fn())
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
}

/** CSS-переменные `superapp.theme.apply()`: `--superapp-primary`, `--superapp-text-muted`, … */
const THEME_VARS: Record<keyof ThemeColors, string> = {
  primary: '--superapp-primary',
  background: '--superapp-background',
  surface: '--superapp-surface',
  text: '--superapp-text',
  textMuted: '--superapp-text-muted',
  border: '--superapp-border'
}

function getTheme(): Promise<Theme> {
  return withFallback('theme.get', undefined, webTheme)
}

/**
 * Смена сети: в супер-аппе — его событие `network`; вне его или в супер-аппе без этого
 * события (старая версия) — online/offline браузера.
 */
function onNetworkChange(fn: (status: NetworkStatus) => void): () => void {
  if (!inShell) return onWebNetwork(fn)
  let stopped = false
  let offWeb: (() => void) | undefined
  const off = on('network', fn)
  capabilities().then((caps) => {
    if (!stopped && !caps?.events.includes('network')) offWeb = onWebNetwork(fn)
  }, () => {})
  return () => {
    stopped = true
    off()
    offWeb?.()
  }
}

/** Смена темы: в супер-аппе — его событие `theme`, вне его — тема системы. */
function onThemeChange(fn: (theme: Theme) => void): () => void {
  return inShell ? on('theme', fn) : onWebTheme(fn)
}

function setTheme(target: HTMLElement, theme: Theme) {
  target.dataset.superappTheme = theme.scheme
  // Системные элементы (скроллбар, поля, чекбоксы) — в той же теме
  target.style.colorScheme = theme.scheme
  for (const key of Object.keys(THEME_VARS) as (keyof ThemeColors)[]) {
    const value = theme.colors?.[key]
    if (value) target.style.setProperty(THEME_VARS[key], value)
    else target.style.removeProperty(THEME_VARS[key])
  }
}

function applyTheme(target?: HTMLElement): () => void {
  if (typeof document === 'undefined') return () => {}
  const el = target ?? document.documentElement
  let changed = false
  const off = onThemeChange((theme) => {
    changed = true
    setTheme(el, theme)
  })
  // Событие могло прийти раньше ответа — тогда оно новее
  getTheme().then(theme => !changed && setTheme(el, theme), () => {})
  return off
}

/** Тип объекта `superapp` — для своих обёрток и моков в тестах */
export type SuperApp = typeof superapp

export default superapp
