export const AuthUser = Object.freeze({
    ANY: 0, // not logged in
    SAME_USER: 1, 
    ADMIN: 2, 
    VALID_USER: 4, // authenticated
    SUBSCRIBED_USER: 16 // additional features
});

/**
 * Enum-like mapping for AuthProviderType identifiers.
 * Backed by the AuthProviderType table (AuthProviderTypeId, Name).
 */
export const AuthProviderTypeId = Object.freeze({
  GOOGLE: 1,
  MICROSOFT: 2,
  APPLE: 3,
  EMAIL: 4,
});

/**
 * Enum-like keys for auth provider configuration and strategy naming.
 */
export const AuthProviderKey = Object.freeze({
  GOOGLE: "google",
  MICROSOFT: "microsoft",
  APPLE: "apple",
  EMAIL: "email",
});

/**
 * Enum-like mapping for CalendarProviderType identifiers.
 * Backed by the CalendarProviderType table (CalendarProviderTypeId, Name).
 */
export const CalendarProviderTypeId = Object.freeze({
  GOOGLE_CALENDAR: 1,
  MICROSOFT_OUTLOOK: 2,
  APPLE_CALENDAR: 3,
  CALCOM: 4,
});

export const SubscriptionDefinitionId = Object.freeze({
  INCLUDE_USER_CREATED_EVENTS: "include_user_created_events",
});

// Dots are excluded from the domain labels so they cannot also be consumed by
// the previous quantifier. [^\s@]+\.[^\s@]+ backtracks on strings like "!@!.!.!.".
export const emailRegex = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;