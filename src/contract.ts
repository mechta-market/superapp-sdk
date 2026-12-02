/**
 * Контракт моста супер-апп ↔ мини-приложение: один файл на обе стороны.
 * Его импортируют SDK (`sdk/src/index.ts`) и оболочка (`app/utils/bridge.ts`):
 * обработчики оболочки типизированы по `Methods` (`HandlerMap`), поэтому метод,
 * которого нет в контракте (или метод контракта без обработчика), не соберётся.
 *
 * Транспорт — сообщения ниже: в WebView мобильного приложения строкой JSON через
 * нативный мост, в iframe веб-версии — `postMessage`.
 */

/** Версия протокола. Меняется только при несовместимых изменениях сообщений. */
export const PROTOCOL = 1

// ---------------------------------------------------------------------------
// Данные
// ---------------------------------------------------------------------------

export type Platform = 'ios' | 'android' | 'web'

export interface PlatformInfo {
  platform: Platform
  /** true — мобильное приложение (нативный WebView), false — веб-версия (iframe) */
  native: boolean
}

export interface Position {
  lat: number
  lng: number
  /** Точность, метры */
  accuracy: number
  timestamp: number
}

export interface Photo {
  /** data:image/jpeg;base64,… */
  dataUrl: string
  format: string
}

export interface ScanResult {
  text: string
  /** QR_CODE, EAN_13, CODE_128, … */
  format: string
}

/**
 * Файл, выбранный в супер-аппе (`file.pick`), как он идёт по мосту. SDK отдаёт
 * приложению обычный `File` — этот тип нужен только без SDK.
 */
export interface PickedFile {
  name: string
  /** MIME-тип: image/jpeg, application/pdf, … */
  type: string
  /** Байты */
  size: number
  /** data:<type>;base64,… */
  dataUrl: string
}

export interface User {
  id: string
  name: string
  email?: string
}

export type PermissionState = 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale'

export type ConnectionType = 'wifi' | 'cellular' | 'none' | 'unknown'

/** Сеть телефона (`network.status`, событие `network`) */
export interface NetworkStatus {
  connected: boolean
  /** Вне супер-аппа браузер знает только, есть ли сеть: `unknown` или `none` */
  type: ConnectionType
}

export type ColorScheme = 'light' | 'dark'

/** Цвета супер-аппа в текущей теме — CSS-цвета `rgb(…)` / `rgba(…)` */
export interface ThemeColors {
  /** Фирменный цвет: кнопки, ссылки, активные элементы */
  primary: string
  /** Фон экрана */
  background: string
  /** Фон карточек, полей и выделенных блоков */
  surface: string
  /** Основной текст */
  text: string
  /** Второстепенный текст: подписи, подсказки */
  textMuted: string
  /** Линии и рамки */
  border: string
}

/** Тема супер-аппа (`theme.get`, событие `theme`) — чтобы мини-приложение выглядело с ним одинаково */
export interface Theme {
  /** Светлая или тёмная */
  scheme: ColorScheme
  /** Цвета. Нет — супер-аппа нет (веб-вариант SDK знает только `scheme`) */
  colors?: ThemeColors
}

/** Возможности, которым нужно разрешение телефона (его спрашивает система, один раз на супер-апп). */
export type Capability = 'camera' | 'geolocation' | 'scanner'

/** Что умеет супер-апп, в котором открыто приложение (`app.capabilities`). */
export interface Capabilities extends PlatformInfo {
  protocol: number
  /** Методы, которые супер-апп выполнит здесь (в веб-версии — без нативных) */
  methods: MethodName[]
  /** События, которые супер-апп может прислать */
  events: EventName[]
  /**
   * Возможности, доступные приложению здесь. Отдельного согласия по приложениям в супер-аппе
   * нет: при первом вызове система сама спросит разрешение телефона
   */
  granted: Capability[]
}

// ---------------------------------------------------------------------------
// Параметры методов
// ---------------------------------------------------------------------------

type NoArgs = Record<string, never>

export interface GeolocationOptions {
  highAccuracy?: boolean
  /** мс, по умолчанию 15000, не больше 60000 */
  timeout?: number
}

export interface CameraOptions {
  /** 'camera' — снять, 'photos' — из галереи, 'prompt' — спросить */
  source?: 'camera' | 'photos' | 'prompt'
  /** 10…100, по умолчанию 80 */
  quality?: number
  /** Ширина в пикселях, по умолчанию 1600, не больше 4096 */
  width?: number
}

export interface ScanOptions {
  /** Подсказка на экране сканера, до 120 символов */
  instructions?: string
}

/** Выбор файлов (фото, PDF, документы) — системное окно выбора файла. */
export interface FileOptions {
  /**
   * Какие файлы можно выбрать — MIME-типы, как `accept` у `<input type="file">`:
   * `['image/*', 'application/pdf']`. Пусто — любые
   */
  types?: string[]
  /** true — можно выбрать несколько файлов */
  multiple?: boolean
}

/** Системное окно «Поделиться». Нужно хотя бы одно из text и url. */
export interface ShareOptions {
  /** Заголовок (тема письма и т.п.), до 200 символов */
  title?: string
  /** Текст, до 2000 символов */
  text?: string
  /** Ссылка http(s) */
  url?: string
}

/**
 * Сохранить файл на телефон (`file.save`): системное окно, в котором пользователь выбирает
 * «Сохранить в Файлы», загрузки или приложение. Файловой системы телефона мини-приложение не видит.
 */
export interface SaveFileOptions {
  /** Имя с расширением: `check-42.pdf`. До 120 символов, `/` и `\` заменяются */
  name: string
  /** data:<type>;base64,… — до 20 МБ */
  dataUrl: string
}

/** Открыть ссылку в браузере (`browser.open`): оплата, договор, внешний сайт. */
export interface BrowserOptions {
  /** https-адрес */
  url: string
  /**
   * 'system' (по умолчанию) — браузер поверх супер-аппа (SFSafariViewController, Custom Tabs);
   * 'inapp' — встроенный WebView с панелью и кнопкой «Закрыть»;
   * 'external' — отдельное приложение браузера. Закрытие браузера — событие `browserClosed`
   * (кроме 'external')
   */
  mode?: 'system' | 'inapp' | 'external'
}

/** Запрет скриншотов и записи экрана, пока открыт экран с секретом (QR оплаты, код) */
export interface SecureOptions {
  enabled: boolean
}

/**
 * Хранилище мини-приложения в супер-аппе (`storage.get` / `storage.set`): строки по ключу.
 * Своё у каждого мини-приложения и каждого пользователя — чужие значения не видны.
 * Ключ — латиница, цифры, `.`, `_`, `-`, до 128 символов; значение — до 64 КБ.
 */
export interface StorageGetOptions {
  key: string
}

export interface StorageSetOptions {
  key: string
  /** null — удалить */
  value: string | null
}

// ---------------------------------------------------------------------------
// Методы и события
// ---------------------------------------------------------------------------

export interface Methods {
  'app.close': { args: NoArgs, result: void }
  'app.capabilities': { args: NoArgs, result: Capabilities }
  'platform.info': { args: NoArgs, result: PlatformInfo }
  'user.get': { args: NoArgs, result: User | null }
  'auth.loginRequired': { args: NoArgs, result: void }
  'geolocation.current': { args: GeolocationOptions, result: Position }
  'camera.take': { args: CameraOptions, result: Photo }
  'scanner.scan': { args: ScanOptions, result: ScanResult }
  'push.status': { args: NoArgs, result: { permission: PermissionState } }
  'share.open': { args: ShareOptions, result: void }
  'file.pick': { args: FileOptions, result: PickedFile[] }
  'theme.get': { args: NoArgs, result: Theme }
  'app.openSettings': { args: NoArgs, result: void }
  'network.status': { args: NoArgs, result: NetworkStatus }
  'file.save': { args: SaveFileOptions, result: void }
  'browser.open': { args: BrowserOptions, result: void }
  'screen.secure': { args: SecureOptions, result: void }
  'storage.get': { args: StorageGetOptions, result: { value: string | null } }
  'storage.set': { args: StorageSetOptions, result: void }
}

export type MethodName = keyof Methods
export type MethodArgs<M extends MethodName> = Methods[M]['args']
export type MethodResult<M extends MethodName> = Methods[M]['result']

export interface Events {
  /** Тема супер-аппа сменилась (пользователь переключил светлую/тёмную) */
  theme: Theme
  /** Сеть появилась, пропала или сменилась (Wi-Fi ↔ мобильная) */
  network: NetworkStatus
  /** Пользователь закрыл браузер, открытый `browser.open` (например, вернулся с оплаты) */
  browserClosed: Record<string, never>
}

export type EventName = keyof Events

/** Все события контракта — оболочка отдаёт их в `Capabilities.events`. */
export const EVENTS: EventName[] = ['theme', 'network', 'browserClosed']

// ---------------------------------------------------------------------------
// Ошибки
// ---------------------------------------------------------------------------

/**
 *   not_in_superapp — сайт открыт не внутри супер-аппа (и запасного веб-варианта нет)
 *   not_supported   — здесь эта возможность недоступна (веб-версия, старый браузер)
 *   denied          — пользователь запретил доступ (в супер-аппе или в настройках телефона)
 *   cancelled       — пользователь закрыл камеру/сканер
 *   unavailable     — например, геолокация выключена
 *   not_allowed     — супер-апп не даёт приложению этих данных
 *   unknown_method  — супер-апп старой версии, метода нет
 *   timeout         — супер-апп не ответил
 *   failed          — прочее
 */
export const ERROR_CODES = [
  'not_in_superapp',
  'not_supported',
  'denied',
  'cancelled',
  'unavailable',
  'not_allowed',
  'unknown_method',
  'timeout',
  'failed'
] as const

export type ErrorCode = typeof ERROR_CODES[number]

// ---------------------------------------------------------------------------
// Сообщения
// ---------------------------------------------------------------------------

/** мини-приложение → супер-апп */
export type ClientMessage =
  | { type: 'superapp:call', id: number, method: string, args?: unknown }
  /** SDK готов принимать события: супер-апп отдаёт накопленные (пуш, открывший приложение) */
  | { type: 'superapp:ready', version?: string }

/** супер-апп → мини-приложение */
export type ShellMessage =
  | { type: 'superapp:result', id: number, result?: unknown, error?: { code: ErrorCode, message: string } }
  | { type: 'superapp:event', name: EventName, data: unknown }
