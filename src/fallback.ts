import type {
  BrowserOptions,
  CameraOptions,
  ErrorCode,
  FileOptions,
  GeolocationOptions,
  NetworkStatus,
  Photo,
  Position,
  SaveFileOptions,
  ScanOptions,
  ScanResult,
  ShareOptions,
  Theme
} from './contract'

/**
 * Веб-варианты нативных возможностей: когда сайт открыт в обычном браузере или
 * в iframe веб-версии супер-аппа. Результат — той же формы, что у супер-аппа,
 * поэтому мини-приложению не нужно писать две ветки.
 */

/**
 * Ошибка SDK: у неё всегда есть `code` из контракта. Проверять в `catch` — `isSuperAppError(e)`,
 * а не приведением типа: TypeScript не знает, чем отклонён промис.
 */
export class SuperAppError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'SuperAppError'
    this.code = code
  }
}

export function makeError(code: ErrorCode, message?: string): SuperAppError {
  return new SuperAppError(code, message)
}

const hasDom = typeof window !== 'undefined' && typeof document !== 'undefined'

// ---------------------------------------------------------------------------
// Камера и галерея: <input type="file">
// ---------------------------------------------------------------------------

export const cameraAvailable = hasDom

/**
 * Выбор фото через `<input type="file">`. Вызывать сразу из обработчика нажатия:
 * браузер открывает выбор файла только по действию пользователя.
 */
export function webCamera(options: CameraOptions = {}): Promise<Photo> {
  if (!cameraAvailable) return Promise.reject(makeError('not_supported', 'Нет браузера'))
  const quality = Math.min(Math.max(Number(options.quality) || 80, 10), 100) / 100
  const maxWidth = Math.min(Number(options.width) || 1600, 4096)
  // capture — сразу камера на телефоне; без него браузер сам предложит камеру или галерею
  const capture = options.source === 'camera' || options.source === undefined
  return pickWithInput({ accept: 'image/*', capture }).then(([file]) => toPhoto(file!, maxWidth, quality))
}

export const fileAvailable = hasDom

/**
 * Выбор файлов через `<input type="file">` — как есть, без сжатия. Вызывать сразу из
 * обработчика нажатия: браузер открывает выбор файла только по действию пользователя.
 */
export function webPickFiles(options: FileOptions = {}): Promise<File[]> {
  if (!fileAvailable) return Promise.reject(makeError('not_supported', 'Нет браузера'))
  const accept = (Array.isArray(options.types) ? options.types : []).filter(t => typeof t === 'string').join(',')
  return pickWithInput({ accept, multiple: !!options.multiple })
}

/** Окно выбора файла браузера; закрыли без выбора — `cancelled`. */
function pickWithInput(opts: { accept: string, multiple?: boolean, capture?: boolean }): Promise<File[]> {
  return new Promise<File[]>((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    if (opts.accept) input.accept = opts.accept
    input.multiple = !!opts.multiple
    if (opts.capture) input.setAttribute('capture', 'environment')
    input.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0'

    let done = false
    const finish = (files: File[]) => {
      if (done) return
      done = true
      window.removeEventListener('focus', onFocus)
      input.remove()
      if (files.length) resolve(files)
      else reject(makeError('cancelled', 'Отменено пользователем'))
    }
    const chosen = () => Array.from(input.files ?? [])
    // Браузеры без события cancel: окно выбора закрылось, а файла нет
    const onFocus = () => setTimeout(() => finish(chosen()), 1000)

    input.addEventListener('change', () => finish(chosen()))
    input.addEventListener('cancel', () => finish([]))
    document.body.appendChild(input)
    setTimeout(() => window.addEventListener('focus', onFocus), 0)
    input.click()
  })
}

/** Файл → JPEG data URL не шире `maxWidth`, как у супер-аппа. */
async function toPhoto(file: File, maxWidth: number, quality: number): Promise<Photo> {
  if (!file.type.startsWith('image/')) throw makeError('failed', 'Это не изображение')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    // Формат, который браузер не декодирует (например, HEIC в Chrome), — отдаём как есть
    return { dataUrl: await readDataUrl(file), format: file.type.split('/')[1] ?? 'jpeg' }
  }
  const scale = Math.min(1, maxWidth / bitmap.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return { dataUrl: canvas.toDataURL('image/jpeg', quality), format: 'jpeg' }
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(makeError('failed', 'Не удалось прочитать файл'))
    reader.readAsDataURL(file)
  })
}

// ---------------------------------------------------------------------------
// Геолокация: navigator.geolocation
// ---------------------------------------------------------------------------

export const geolocationAvailable = hasDom && 'geolocation' in navigator

export function webGeolocation(options: GeolocationOptions = {}): Promise<Position> {
  if (!geolocationAvailable) return Promise.reject(makeError('not_supported', 'Геолокация недоступна в браузере'))
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      pos => resolve({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        timestamp: pos.timestamp
      }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) reject(makeError('denied', 'Нет разрешения на геолокацию'))
        else if (err.code === err.TIMEOUT) reject(makeError('timeout', 'Не удалось определить место'))
        else reject(makeError('unavailable', 'Геолокация недоступна'))
      },
      {
        enableHighAccuracy: options.highAccuracy ?? true,
        timeout: Math.min(Number(options.timeout) || 15000, 60000)
      }
    )
  })
}

// ---------------------------------------------------------------------------
// Сканер: BarcodeDetector + камера (Chrome на Android, Edge; Safari — нет)
// ---------------------------------------------------------------------------

export const scannerAvailable = hasDom
  && 'BarcodeDetector' in window
  && !!navigator.mediaDevices?.getUserMedia

/** Сканер поверх страницы: видео с камеры, подсказка и кнопка «Отмена». */
export async function webScanner(options: ScanOptions = {}): Promise<ScanResult> {
  if (!scannerAvailable) throw makeError('not_supported', 'Сканер недоступен в этом браузере')

  const Detector = (window as any).BarcodeDetector
  const formats: string[] = await Detector.getSupportedFormats?.() ?? []
  if (!formats.length) throw makeError('not_supported', 'Сканер недоступен в этом браузере')
  const detector = new Detector({ formats })

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
  } catch (e: any) {
    if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') throw makeError('denied', 'Нет доступа к камере')
    throw makeError('unavailable', 'Камера недоступна')
  }

  const overlay = document.createElement('div')
  overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;font:16px system-ui,sans-serif;color:#fff'
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  video.style.cssText = 'width:100%;height:100%;object-fit:cover'
  const hint = document.createElement('div')
  hint.textContent = String(options.instructions ?? 'Наведите камеру на штрихкод или QR-код').slice(0, 120)
  hint.style.cssText = 'position:absolute;top:max(24px,env(safe-area-inset-top));left:16px;right:16px;text-align:center;text-shadow:0 1px 3px #000'
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.textContent = 'Отмена'
  cancel.style.cssText = 'position:absolute;bottom:max(24px,env(safe-area-inset-bottom));padding:12px 32px;border:0;border-radius:999px;background:rgba(255,255,255,.9);color:#000;font:inherit'
  overlay.append(video, hint, cancel)
  document.body.appendChild(overlay)

  return new Promise<ScanResult>((resolve, reject) => {
    let stopped = false
    const stop = () => {
      stopped = true
      stream.getTracks().forEach(t => t.stop())
      overlay.remove()
    }
    cancel.addEventListener('click', () => {
      stop()
      reject(makeError('cancelled', 'Сканирование отменено'))
    })
    const tick = async () => {
      if (stopped) return
      try {
        if (video.readyState >= 2) {
          const [code] = await detector.detect(video)
          if (code && !stopped) {
            stop()
            resolve({ text: code.rawValue, format: String(code.format).toUpperCase() })
            return
          }
        }
      } catch {
        // кадр не распознался — пробуем следующий
      }
      setTimeout(tick, 150)
    }
    video.play().then(tick, () => {
      stop()
      reject(makeError('unavailable', 'Камера недоступна'))
    })
  })
}

// ---------------------------------------------------------------------------
// Поделиться: Web Share API (браузеры на телефоне, Safari, Edge; Firefox на компьютере — нет)
// ---------------------------------------------------------------------------

export const shareAvailable = hasDom && typeof navigator.share === 'function'

/** Системное окно «Поделиться» браузера. Вызывать прямо из обработчика нажатия. */
export async function webShare(options: ShareOptions = {}): Promise<void> {
  if (!shareAvailable) throw makeError('not_supported', 'Браузер не умеет «Поделиться»')
  try {
    await navigator.share({ title: options.title, text: options.text, url: options.url })
  } catch (e: any) {
    if (e?.name === 'AbortError') throw makeError('cancelled', 'Отменено пользователем')
    if (e?.name === 'NotAllowedError') throw makeError('denied', 'Браузер не разрешил «Поделиться»')
    throw makeError('failed', e?.message ?? 'Не удалось поделиться')
  }
}

// ---------------------------------------------------------------------------
// Тема: светлая/тёмная из настроек системы (prefers-color-scheme)
// ---------------------------------------------------------------------------

const darkQuery = hasDom && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : null

export const themeAvailable = hasDom

export function webTheme(): Promise<Theme> {
  return Promise.resolve({ scheme: darkQuery?.matches ? 'dark' : 'light' })
}

/** Подписка на смену темы системы. Возвращает функцию отписки. */
export function onWebTheme(fn: (theme: Theme) => void): () => void {
  if (!darkQuery) return () => {}
  const handler = (e: MediaQueryListEvent) => fn({ scheme: e.matches ? 'dark' : 'light' })
  darkQuery.addEventListener('change', handler)
  return () => darkQuery.removeEventListener('change', handler)
}

// ---------------------------------------------------------------------------
// Сеть: navigator.onLine — браузер знает только, есть ли сеть
// ---------------------------------------------------------------------------

export const networkAvailable = hasDom && 'onLine' in navigator

function webNetwork(): NetworkStatus {
  const connected = navigator.onLine
  return { connected, type: connected ? 'unknown' : 'none' }
}

export function webNetworkStatus(): Promise<NetworkStatus> {
  if (!networkAvailable) return Promise.reject(makeError('not_supported', 'Нет браузера'))
  return Promise.resolve(webNetwork())
}

/** Подписка на online/offline браузера. Возвращает функцию отписки. */
export function onWebNetwork(fn: (status: NetworkStatus) => void): () => void {
  if (!networkAvailable) return () => {}
  const handler = () => fn(webNetwork())
  window.addEventListener('online', handler)
  window.addEventListener('offline', handler)
  return () => {
    window.removeEventListener('online', handler)
    window.removeEventListener('offline', handler)
  }
}

// ---------------------------------------------------------------------------
// Сохранить файл: скачивание браузера (<a download>)
// ---------------------------------------------------------------------------

export const saveAvailable = hasDom

export function webSaveFile(options?: SaveFileOptions): Promise<void> {
  if (!saveAvailable) return Promise.reject(makeError('not_supported', 'Нет браузера'))
  if (!options?.dataUrl) return Promise.reject(makeError('failed', 'Нет файла'))
  const comma = options.dataUrl.indexOf(',')
  const type = /^data:([^;,]*)/.exec(options.dataUrl)?.[1] || 'application/octet-stream'
  const binary = atob(options.dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const href = URL.createObjectURL(new Blob([bytes], { type }))
  const a = document.createElement('a')
  a.href = href
  a.download = options.name || 'file'
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Скачивание стартует не сразу — адрес освобождаем позже
  setTimeout(() => URL.revokeObjectURL(href), 60_000)
  return Promise.resolve()
}

// ---------------------------------------------------------------------------
// Браузер: новая вкладка (window.open)
// ---------------------------------------------------------------------------

export const browserAvailable = hasDom

/** Новая вкладка. Вызывать прямо из обработчика нажатия: иначе браузер её заблокирует. */
export function webOpenBrowser(options?: BrowserOptions): Promise<void> {
  if (!browserAvailable) return Promise.reject(makeError('not_supported', 'Нет браузера'))
  let url: URL
  try {
    url = new URL(options?.url ?? '')
  } catch {
    return Promise.reject(makeError('failed', 'Ссылка должна быть https'))
  }
  if (url.protocol !== 'https:') return Promise.reject(makeError('failed', 'Ссылка должна быть https'))
  // С noopener window.open всегда возвращает null — открылась ли вкладка, не узнать
  window.open(url.href, '_blank', 'noopener')
  return Promise.resolve()
}
