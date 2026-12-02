import type { BrowserOptions, CameraOptions, ErrorCode, FileOptions, GeolocationOptions, NetworkStatus, Photo, Position, SaveFileOptions, ScanOptions, ScanResult, ShareOptions, Theme } from './contract';
/**
 * Веб-варианты нативных возможностей: когда сайт открыт в обычном браузере или
 * в iframe веб-версии супер-аппа. Результат — той же формы, что у супер-аппа,
 * поэтому мини-приложению не нужно писать две ветки.
 */
/**
 * Ошибка SDK: у неё всегда есть `code` из контракта. Проверять в `catch` — `isSuperAppError(e)`,
 * а не приведением типа: TypeScript не знает, чем отклонён промис.
 */
export declare class SuperAppError extends Error {
    readonly code: ErrorCode;
    constructor(code: ErrorCode, message?: string);
}
export declare function makeError(code: ErrorCode, message?: string): SuperAppError;
export declare const cameraAvailable: boolean;
/**
 * Выбор фото через `<input type="file">`. Вызывать сразу из обработчика нажатия:
 * браузер открывает выбор файла только по действию пользователя.
 */
export declare function webCamera(options?: CameraOptions): Promise<Photo>;
export declare const fileAvailable: boolean;
/**
 * Выбор файлов через `<input type="file">` — как есть, без сжатия. Вызывать сразу из
 * обработчика нажатия: браузер открывает выбор файла только по действию пользователя.
 */
export declare function webPickFiles(options?: FileOptions): Promise<File[]>;
export declare const geolocationAvailable: boolean;
export declare function webGeolocation(options?: GeolocationOptions): Promise<Position>;
export declare const scannerAvailable: boolean;
/** Сканер поверх страницы: видео с камеры, подсказка и кнопка «Отмена». */
export declare function webScanner(options?: ScanOptions): Promise<ScanResult>;
export declare const shareAvailable: boolean;
/** Системное окно «Поделиться» браузера. Вызывать прямо из обработчика нажатия. */
export declare function webShare(options?: ShareOptions): Promise<void>;
export declare const themeAvailable: boolean;
export declare function webTheme(): Promise<Theme>;
/** Подписка на смену темы системы. Возвращает функцию отписки. */
export declare function onWebTheme(fn: (theme: Theme) => void): () => void;
export declare const networkAvailable: boolean;
export declare function webNetworkStatus(): Promise<NetworkStatus>;
/** Подписка на online/offline браузера. Возвращает функцию отписки. */
export declare function onWebNetwork(fn: (status: NetworkStatus) => void): () => void;
export declare const saveAvailable: boolean;
export declare function webSaveFile(options?: SaveFileOptions): Promise<void>;
export declare const browserAvailable: boolean;
/** Новая вкладка. Вызывать прямо из обработчика нажатия: иначе браузер её заблокирует. */
export declare function webOpenBrowser(options?: BrowserOptions): Promise<void>;
