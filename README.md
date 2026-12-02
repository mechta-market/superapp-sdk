# @mechta/superapp-sdk

SDK для мини-приложений, которые открываются внутри SuperApp: в отдельном WebView мобильного
приложения или в iframe веб-версии.
Даёт доступ к нативным возможностям телефона через супер-апп: камера, геолокация,
сканер штрихкодов, пуш-уведомления. Без зависимостей, один файл ~16 КБ (без минификации).

Сайт сам Capacitor не подключает и о нём не знает: SDK отправляет запрос
супер-аппу (нативный мост WebView или `postMessage` в iframe), тот спрашивает
пользователя, вызывает плагин и возвращает результат.

С версии 1.1.0 SDK работает и в нативном WebView мобильного приложения; версия 1.0.x
там супер-апп не видит (`inShell === false`) — обновите зависимость.

С версии 1.2.0 камера, геолокация и сканер работают и вне мобильного приложения: в iframe
веб-версии и в обычном браузере SDK сам берёт веб-вариант (см. «Веб-варианты»), а
`superapp.supports()` говорит, что доступно здесь.

## Установка

Ставится из этого репозитория по тегу версии, доступ не нужен:

```bash
pnpm add github:mechta-market/superapp-sdk#v1.9.0
```

- Тег `vX.Y.Z` фиксирует версию.
- Собранный `dist` лежит в git, при установке ничего не собирается.

```ts
import { superapp } from '@mechta/superapp-sdk'
```

## Выпуск новой версии

```bash
# 1. правки в src, версия в package.json и VERSION в src/index.ts
pnpm install && pnpm build     # пересобрать dist — его коммитим
git add . && git commit -m "…"
git tag vX.Y.Z && git push && git push --tags
```

В мини-приложениях: поменять тег в зависимости и `pnpm install`.

## Методы

```ts
superapp.inShell                                  // true — сайт внутри супер-аппа
superapp.native                                   // true — в WebView мобильного приложения

await superapp.geolocation.current()              // { lat, lng, accuracy, timestamp }
await superapp.camera.take({ source: 'camera' })  // { dataUrl, format }; 'photos' — из галереи
await superapp.scanner.scan()                     // { text, format: 'QR_CODE' | 'EAN_13' | … }
await superapp.push.status()                      // { permission: 'granted' | … }
await superapp.share({ text, url, title })        // окно «Поделиться»; закрыл — cancelled
await superapp.file.pick({ types, multiple })     // File[] — фото, PDF, документы; закрыл — cancelled
await superapp.file.save(blob, 'check-42.pdf')    // сохранить на телефон: «Сохранить в Файлы», загрузки; до 20 МБ
await superapp.browser.open(url, { mode })        // https-ссылка в браузере поверх супер-аппа: 'system' | 'inapp' | 'external'
superapp.browser.onClose(() => reloadOrder())     // браузер закрыли (вернулись с оплаты); возвращает отписку
await superapp.network.status()                   // { connected, type: 'wifi' | 'cellular' | 'none' | 'unknown' }
superapp.network.onChange(s => …)                 // сеть пропала / появилась; возвращает отписку
await superapp.openSettings()                     // настройки супер-аппа в телефоне — после denied
await superapp.user.get()                         // { id, name, email } — если приложению разрешено
await superapp.user.loginRequired()               // сессия закончилась — супер-апп проведёт через вход
await superapp.platform()                         // { platform: 'ios' | 'android' | 'web', native }
await superapp.theme.get()                        // { scheme: 'light' | 'dark', colors: { primary, … } }
superapp.theme.apply()                            // тема на <html>: --superapp-primary, … и смена
await superapp.close()                            // закрыть мини-приложение
await superapp.screen.secure(true)                // запрет скриншотов (QR оплаты); false — снять. Только в приложении
await superapp.storage.setSecureValue('key', 'v')  // сохранить строку в супер-аппе (null — удалить)
await superapp.storage.getSecureValue('key')       // → 'v' | null. Своё у приложения и пользователя

await superapp.supports('scanner.scan')           // true — сработает здесь (супер-апп или веб-вариант)
await superapp.capabilities()                     // { protocol, platform, native, methods, events, granted } | null

```

## Типы

Все типы — из пакета, своих писать не нужно: контракт (`sdk/src/contract.ts`) общий с
супер-аппом, и при его изменении проверка типов покажет, что поменялось.

```ts
import {
  isSuperAppError,   // проверка ошибки в catch
  SuperAppError,     // класс ошибки: instanceof, code
  ERROR_CODES,       // все коды ошибок списком
  type ErrorCode,
  type SuperApp,     // тип объекта superapp — для обёрток и моков
  type Position, type Photo, type ScanResult, type User, type PlatformInfo,
  type Theme, type ThemeColors, type PermissionState, type Capabilities,
  type GeolocationOptions, type CameraOptions, type ScanOptions, type ShareOptions, type FileOptions,
  type Methods, type MethodName, type MethodArgs, type MethodResult, type Events
} from '@mechta/superapp-sdk'
```

Чего не делать:

```ts
.catch(e => console.warn((e as { code?: string }).code))   // ✗ свой тип, code — просто string
.catch(e => { if (isSuperAppError(e)) console.warn(e.code) }) // ✓ code — ErrorCode

```

## Что доступно здесь

Супер-апп сообщает SDK свои возможности сразу при загрузке страницы (`app.capabilities`):
платформу, методы, которые выполнит здесь (в веб-версии — без нативных), события и
возможности (`granted`), которым нужно разрешение телефона. Прячьте функцию заранее, а не по ошибке:

```ts
const canScan = await superapp.supports('scanner.scan')
```

`capabilities()` возвращает `null` вне супер-аппа и в супер-аппе старой версии.

## Веб-варианты

Где супер-апп метод не даёт (iframe веб-версии, обычный браузер), SDK делает то же
средствами браузера и отдаёт результат той же формы:

| метод | веб-вариант | где не работает |
|---|---|---|
| `camera.take` | выбор файла `<input type="file" capture>`, фото сжимается до `width` в JPEG | — |
| `geolocation.current` | `navigator.geolocation` | — |
| `scanner.scan` | камера + `BarcodeDetector` поверх страницы | Safari, Firefox — `not_supported` |
| `file.pick` | `<input type="file" accept multiple>` | — |
| `share` | `navigator.share` | Firefox на компьютере, Chrome на macOS и Linux — `not_supported` |
| `network.status`, `network.onChange` | `navigator.onLine`, события `online`/`offline` (тип сети — `unknown`) | — |
| `file.save` | скачивание браузера (`<a download>`) | WebView мобильного супер-аппа: не разрешён в админке — `not_supported` |
| `browser.open` | новая вкладка (`window.open`) | WebView мобильного супер-аппа: не разрешён в админке — `not_supported` |

Вызывайте `camera.take()` и `share()` прямо из обработчика нажатия: браузер открывает выбор файла только
по действию пользователя. SDK решает, куда идти, синхронно, если ответ супер-аппа о
возможностях уже пришёл (он запрашивается при загрузке страницы).

В iframe веб-версии камера и геолокация разрешены супер-аппом (`allow="camera; geolocation; web-share"`);
браузер всё равно спросит пользователя сам.

## Файлы (фото, PDF, документы)

В WebView мобильного супер-аппа на Android обычный `<input type="file">` не открывается —
выбирайте файлы через SDK (на iOS и в вебе так же работает). Результат — обычные `File`, как из `<input>`: сразу в `FormData`.

```ts
const files = await superapp.file.pick({
  types: ['image/jpeg', 'image/png', 'application/pdf'],  // как accept у <input>; пусто — любые
  multiple: true
})
const form = new FormData()
files.forEach(f => form.append('file', f))
```

- Окно выбора — системное (фото из галереи, PDF и документы из файлов), разрешений не нужно.
  Снять фото камерой — `superapp.camera.take()`.
- Файл идёт по мосту строкой: не больше 20 МБ на файл и 50 МБ на все выбранные (`failed`).
- HEIC с iPhone супер-апп отдаёт в JPEG, если `image/heic` нет в `types` явно.
- Вне мобильного приложения — выбор файла браузера: вызывайте прямо из обработчика нажатия.

## Вход внутри супер-аппа

Мини-приложение входит само, своим OIDC-клиентом и SDK входа (например,
`@mechta-dev/auth-js`). В WebView мобильного супер-аппа уже есть SSO-сессия
пользователя: супер-апп передаёт её туда перед открытием приложения. Поэтому:

- внутри супер-аппа (`superapp.native`) входите с `prompt: 'none'` — без формы;
  форма входа во встроенном WebView запрещена (RFC 8252) и там не нужна;
- на `login_required` (и любой другой ошибке входа без формы) вызовите
  `superapp.user.loginRequired()`: супер-апп заново передаст сессию и откроет
  приложение снова, а если и его сессии нет — проведёт пользователя через вход;
- выход — как обычно (`logout()` вашего SDK): он завершит и сессию супер-аппа,
  это один вход.

```ts
if (superapp.native) {
  try {
    await auth.login({ prompt: 'none' })
  } catch {
    await superapp.user.loginRequired()
  }
}
```

В auth мини-приложению нужен адрес возврата на своём домене: на этот домен ID
отпускает WebView после передачи сессии.

## Кнопка «Закрыть» в мобильном приложении

В WebView мобильного супер-аппа шапки оболочки нет: приложение занимает весь экран под
статус-баром, а поверх него в **правом верхнем углу** — круглая кнопка ✕ супер-аппа
(32×32, отступ 8 от верхнего и правого края). Не кладите туда важные элементы — оставьте
справа сверху свободный квадрат примерно 48×48:

```css
.in-superapp .header { padding-right: 48px; }
```

```ts
if (superapp.native) document.documentElement.classList.add('in-superapp')
```

Кнопка «Назад» Android идёт по истории приложения, на первой странице — закрывает его.

## Ошибки

Все методы возвращают Promise; при ошибке у неё есть `code`:

| code | что значит | что делать |
|---|---|---|
| `not_in_superapp` | сайт открыт в обычном браузере, а у метода нет веб-варианта | скрыть функцию |
| `not_supported` | здесь недоступно (нет ни нативного, ни веб-варианта — например, сканер в Safari) | скрыть функцию или ввод вручную |
| `denied` | пользователь запретил доступ | объяснить, зачем нужен доступ |
| `cancelled` | закрыл камеру или сканер | ничего |
| `unavailable` | например, выключена геолокация | попросить включить |
| `not_allowed` | супер-апп не даёт приложению этих данных | — |
| `unknown_method` | старая версия супер-аппа | скрыть функцию |
| `timeout` | супер-апп не ответил | повторить |

Промис отклоняется `SuperAppError`. TypeScript не знает, чем отклонён промис (`e` в `catch` —
`unknown`), поэтому проверяйте `isSuperAppError` — после неё `e.code` типизирован:

```ts
try {
  const { text } = await superapp.scanner.scan()
} catch (e) {
  if (isSuperAppError(e, 'cancelled')) return
  if (isSuperAppError(e, ['not_supported', 'denied'])) showManualInput()
  else throw e
}
```

`isSuperAppError` узнаёт и ошибки другой копии SDK в том же бандле (по коду из контракта).

## Тема

Мини-приложение может выглядеть как супер-апп: светлая или тёмная тема и его цвета.

Проще всего — `superapp.theme.apply()` при старте. SDK ставит на `<html>`
`data-superapp-theme="light" | "dark"`, `color-scheme` и CSS-переменные, а при смене темы
в супер-аппе обновляет их сам:

```ts
superapp.theme.apply()
```

```css
body   { background: var(--superapp-background, #fff); color: var(--superapp-text, #000); }
.btn   { background: var(--superapp-primary, #e61771); }
.card  { background: var(--superapp-surface, #f5f5f5); border: 1px solid var(--superapp-border, #e5e5e5); }
.hint  { color: var(--superapp-text-muted, #666); }

[data-superapp-theme="dark"] .logo { filter: invert(1); }
```

| Переменная | Что |
|---|---|
| `--superapp-primary` | фирменный цвет: кнопки, ссылки |
| `--superapp-background` | фон экрана |
| `--superapp-surface` | фон карточек и полей |
| `--superapp-text` | основной текст |
| `--superapp-text-muted` | подписи, подсказки |
| `--superapp-border` | линии и рамки |

Вне супер-аппа (обычный браузер) и в супер-аппе до SDK 1.6 переменных нет — тема берётся
из настроек системы (`prefers-color-scheme`), поэтому в `var()` пишите запасной цвет.

Сами, без CSS-переменных:

```ts
const { scheme, colors } = await superapp.theme.get()   // colors нет вне супер-аппа
const off = superapp.theme.onChange(theme => { … })      // смена темы; off() — отписка
```

Для Tailwind (`dark:`) — свой вариант по атрибуту:

```css
@custom-variant dark (&:where([data-superapp-theme="dark"], [data-superapp-theme="dark"] *));
```

## Пуш-уведомления

Токен устройства один на весь супер-апп, мини-приложению он не выдаётся.
Пуш отправляет бэкенд супер-аппа, в `data` указывается:

- `appId` — id мини-приложения в супер-аппе;
- `path` — страница внутри него (`/orders/42`), необязательно;
- любые свои поля.

По нажатию на уведомление супер-апп сам открывает мини-приложение сразу на странице
`path` (`https://<приложение>/orders/42`). Если оно уже открыто, эта страница загружается
в нём же. Мини-приложению ничего слушать не нужно: страница `path` должна просто
открываться по прямому адресу (роутер в режиме history, без хэша).

`path` — только путь от корня на домене приложения: адрес с чужим хостом (`//…`,
`https://…`) не откроется.

С SDK 1.7 события `push` нет: в 1.6 и раньше оно дублировало этот переход.

## Протокол (если без SDK)

Методы, события и форма сообщений — `sdk/src/contract.ts`.

В iframe веб-версии — `postMessage` родительскому окну:

```js
// запрос
window.parent.postMessage({ type: 'superapp:call', id: 1, method: 'scanner.scan', args: {} }, '*')
// ответ: { type: 'superapp:result', id: 1, result } | { …, error: { code, message } }
// события: { type: 'superapp:event', name: 'theme', data }
// готовность к событиям: window.parent.postMessage({ type: 'superapp:ready' }, '*')
```

Принимайте сообщения только от `window.parent`.

В WebView мобильного приложения — те же сообщения строкой JSON:

```js
const msg = JSON.stringify({ type: 'superapp:call', id: 1, method: 'scanner.scan', args: {} })
// iOS
window.webkit.messageHandlers.superapp.postMessage(msg)
// Android
window.SuperAppNativeAndroid.postMessage(msg)
// ответы и события: супер-апп вызывает window.__superappReceive(json)
window.__superappReceive = json => handle(JSON.parse(json))
```
