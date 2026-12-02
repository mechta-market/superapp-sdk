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
import { type BrowserOptions, type Capabilities, type CameraOptions, type ErrorCode, type Events, type FileOptions, type GeolocationOptions, type MethodArgs, type MethodName, type MethodResult, type NetworkStatus, type PermissionState, type Photo, type PlatformInfo, type Position, type ScanOptions, type ScanResult, type ShareOptions, type Theme, type User } from './contract';
import { SuperAppError } from './fallback';
export * from './contract';
export { SuperAppError };
export declare const VERSION = "1.10.0";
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
export declare function isSuperAppError(e: unknown, code?: ErrorCode | readonly ErrorCode[]): e is SuperAppError;
/** Низкоуровневый вызов метода супер-аппа (без веб-вариантов). */
export declare function call<M extends MethodName>(method: M, args?: MethodArgs<M>, options?: {
    timeout?: number;
}): Promise<MethodResult<M>>;
export declare function call<T = unknown>(method: string, args?: unknown, options?: {
    timeout?: number;
}): Promise<T>;
/** Подписка на события супер-аппа. Возвращает функцию отписки. */
export declare function on<K extends keyof Events>(name: K, fn: (data: Events[K]) => void): () => void;
/**
 * Сообщить супер-аппу, что SDK готов принимать события. Вызывается само при первой
 * подписке; вызовите вручную, если подписываетесь позже, чем грузится страница.
 */
export declare function ready(): void;
/**
 * Что умеет супер-апп, в котором открыт сайт: платформа, доступные методы и события,
 * доступные возможности. `null` — сайт не в супер-аппе или супер-апп старой версии.
 */
export declare function capabilities(): Promise<Capabilities | null>;
/** Сработает ли метод здесь — через супер-апп или веб-вариант SDK. */
export declare function supports(method: MethodName): Promise<boolean>;
export declare const superapp: {
    VERSION: string;
    /** Сайт открыт внутри супер-аппа */
    inShell: boolean;
    /**
     * Сайт открыт в WebView мобильного супер-аппа: вход там — только по SSO без формы
     * (`prompt=none`), а при `login_required` — `superapp.user.loginRequired()`.
     */
    native: boolean;
    call: typeof call;
    on: typeof on;
    ready: typeof ready;
    capabilities: typeof capabilities;
    supports: typeof supports;
    /** То же, что `isSuperAppError` */
    isError: typeof isSuperAppError;
    /** Закрыть мини-приложение и вернуться на главную супер-аппа */
    close: () => Promise<void>;
    /**
     * Настройки супер-аппа в телефоне — после `denied`, чтобы пользователь сам включил камеру,
     * геолокацию или уведомления. Только в мобильном приложении
     */
    openSettings: () => Promise<void>;
    /** Платформа супер-аппа: ios | android | web */
    platform: () => Promise<PlatformInfo>;
    user: {
        /** Кто вошёл в супер-апп (если приложению разрешено) */
        get: () => Promise<User | null>;
        /**
         * Войти не получилось (в WebView супер-аппа — `login_required` на `prompt=none`):
         * супер-апп заново передаст свою сессию и откроет приложение снова
         */
        loginRequired: () => Promise<void>;
    };
    geolocation: {
        /** Текущие координаты */
        current: (options?: GeolocationOptions) => Promise<Position>;
    };
    camera: {
        /**
         * Сделать фото ('camera'), выбрать из галереи ('photos') или спросить ('prompt').
         * Вызывайте прямо из обработчика нажатия: в вебе это выбор файла браузера.
         */
        take: (options?: CameraOptions) => Promise<Photo>;
    };
    scanner: {
        /** Отсканировать штрихкод или QR-код */
        scan: (options?: ScanOptions) => Promise<ScanResult>;
    };
    push: {
        /** Разрешены ли уведомления у супер-аппа */
        status: () => Promise<{
            permission: PermissionState;
        }>;
    };
    /**
     * Системное окно «Поделиться»: текст и/или ссылка. В мобильном приложении — нативное
     * окно, в вебе — `navigator.share` (вызывайте прямо из обработчика нажатия).
     * Закрыл без выбора — `cancelled`.
     */
    share: (options: ShareOptions) => Promise<void>;
    file: {
        /**
         * Выбрать файлы (фото, PDF, документы) — системное окно выбора файла. Результат —
         * обычные `File`, как из `<input type="file">`: сразу в `FormData`. Вне мобильного
         * приложения — выбор файла браузера (вызывайте прямо из обработчика нажатия).
         * Закрыл без выбора — `cancelled`.
         *
         *   const files = await superapp.file.pick({ types: ['image/*', 'application/pdf'], multiple: true })
         */
        pick: (options?: FileOptions) => Promise<File[]>;
        /**
         * Сохранить файл на телефон (чек, договор, фото): системное окно — «Сохранить в Файлы»,
         * загрузки, мессенджер. Вне мобильного приложения — скачивание браузера. До 20 МБ.
         * Закрыл без выбора — `cancelled`.
         *
         *   const pdf = await (await fetch('/api/check/42.pdf')).blob()
         *   await superapp.file.save(pdf, 'check-42.pdf')
         */
        save: (data: Blob, name?: string) => Promise<void>;
    };
    screen: {
        /**
         * Запретить (`true`) или разрешить (`false`) скриншоты и запись экрана — на время экрана
         * с секретом (QR оплаты, код). Только в мобильном приложении: Android — скриншот чёрный,
         * iOS — в переключателе приложений содержимое скрыто. Супер-апп снимает запрет сам, когда
         * мини-приложение закрыли или скрыли
         */
        secure: (enabled: boolean) => Promise<void>;
    };
    storage: {
        /**
         * Значение, сохранённое `setSecureValue` (null — нет). Хранится в супер-аппе отдельно для
         * мини-приложения и пользователя: не пропадает при очистке данных сайта, другому
         * сотруднику на том же телефоне не видно. Ключ — латиница, цифры, `.`, `_`, `-`.
         *
         *   const token = await superapp.storage.getSecureValue('device.token')
         */
        getSecureValue: (key: string) => Promise<string | null>;
        /**
         * Сохранить строку по ключу (до 64 КБ); null — удалить. Объекты — через JSON.stringify.
         *
         *   await superapp.storage.setSecureValue('device.token', token)
         */
        setSecureValue: (key: string, value: string | null) => Promise<void>;
    };
    network: {
        /** Есть ли сеть и какая: wifi, cellular, none, unknown */
        status: () => Promise<NetworkStatus>;
        /** Смена сети. Возвращает функцию отписки */
        onChange: typeof onNetworkChange;
    };
    browser: {
        /**
         * Открыть https-ссылку в браузере поверх супер-аппа (оплата, договор, внешний сайт).
         * `mode`: 'system' (по умолчанию), 'inapp', 'external'. Вне мобильного приложения — новая
         * вкладка (вызывайте прямо из обработчика нажатия). Промис — когда браузер открыт;
         * когда его закроют — `superapp.browser.onClose`.
         */
        open: (url: string, options?: Omit<BrowserOptions, "url">) => Promise<void>;
        /** Пользователь закрыл браузер (кроме 'external'). Возвращает функцию отписки */
        onClose: (fn: () => void) => (() => void);
    };
    theme: {
        /**
         * Тема супер-аппа: `scheme` ('light' | 'dark') и `colors`. Вне супер-аппа — тема
         * системы, без `colors`.
         */
        get: typeof getTheme;
        /** Смена темы. Возвращает функцию отписки */
        onChange: typeof onThemeChange;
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
        apply: typeof applyTheme;
    };
};
declare function getTheme(): Promise<Theme>;
/**
 * Смена сети: в супер-аппе — его событие `network`; вне его или в супер-аппе без этого
 * события (старая версия) — online/offline браузера.
 */
declare function onNetworkChange(fn: (status: NetworkStatus) => void): () => void;
/** Смена темы: в супер-аппе — его событие `theme`, вне его — тема системы. */
declare function onThemeChange(fn: (theme: Theme) => void): () => void;
declare function applyTheme(target?: HTMLElement): () => void;
/** Тип объекта `superapp` — для своих обёрток и моков в тестах */
export type SuperApp = typeof superapp;
export default superapp;
