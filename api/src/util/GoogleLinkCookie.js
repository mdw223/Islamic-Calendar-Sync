import jwt from "jsonwebtoken";
import { authCookieConfig, jwtConfig } from "../Config.js";

export const GOOGLE_LINK_COOKIE = "google_link";
const GOOGLE_LINK_PURPOSE = "google-link";
const GOOGLE_LINK_TTL_SECONDS = 10 * 60;

// Path is the browser path. The API is mounted behind a proxy that strips /api.
export const googleLinkCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  path: "/api/auth/google",
  secure: (process.env.NODE_ENV || "development") === "production",
  maxAge: GOOGLE_LINK_TTL_SECONDS * 1000,
  domain: authCookieConfig.OPTIONS.domain,
};

export function signGoogleLinkToken(userId) {
  return jwt.sign(
    { sub: userId, purpose: GOOGLE_LINK_PURPOSE },
    jwtConfig.SECRET,
    {
      algorithm: jwtConfig.ALGORITHM,
      expiresIn: GOOGLE_LINK_TTL_SECONDS,
    },
  );
}

export function readGoogleLinkUserId(req) {
  const token = req?.cookies?.[GOOGLE_LINK_COOKIE];
  if (!token || typeof token !== "string") return null;
  try {
    const payload = jwt.verify(token, jwtConfig.SECRET, {
      algorithms: [jwtConfig.ALGORITHM],
    });
    if (payload?.purpose !== GOOGLE_LINK_PURPOSE || payload.sub == null) return null;
    const userId = Number(payload.sub);
    return Number.isInteger(userId) && userId > 0 ? userId : null;
  } catch {
    return null;
  }
}

export function setGoogleLinkCookie(res, userId) {
  res.cookie(GOOGLE_LINK_COOKIE, signGoogleLinkToken(userId), googleLinkCookieOptions);
}

export function clearGoogleLinkCookie(res) {
  res.clearCookie(GOOGLE_LINK_COOKIE, googleLinkCookieOptions);
}
