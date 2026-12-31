// localStorage wrappers: every access in try/catch (Safari private mode throws, iOS has a quota).
export function lsGet(key) {
    try {
        return localStorage.getItem(key);
    }
    catch {
        return null;
    }
}
export function lsSet(key, value) {
    try {
        localStorage.setItem(key, value);
    }
    catch { /* ignore — app still works this session */ }
}
export function lsDel(key) {
    try {
        localStorage.removeItem(key);
    }
    catch { /* ignore */ }
}
