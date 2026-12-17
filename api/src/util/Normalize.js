export function normalizeString(value) {
    return String(value ?? "").trim();
}

export function normalizeEmail(value) {
    return normalizeString(value).toLowerCase();
}