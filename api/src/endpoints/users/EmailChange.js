import UserDOA from "../../model/db/doa/UserDOA.js";
import { appConfig } from "../../Config.js";
import { hashEmailChangeToken } from "../../util/EmailChangeToken.js";
import { AuthProviderTypeId } from "../../Constants.js";

// OR covers both Google states that email-change confirm must disconnect:
// a bound account (GoogleSubject set) and a legacy Google account whose
// subject is still empty until the next Google login. AND would miss that
// unbound Google row, leave AuthProviderTypeId as Google, and skip the
// disconnect notice after the app email changes.
function wasGoogleLinked(user) {
  return Boolean(user?.googleSubject) || Number(user?.authProviderTypeId) === AuthProviderTypeId.GOOGLE;
}

function settingsRedirect(result) {
  const frontendBase = appConfig.BASE_URL || "";
  return `${frontendBase}/settings?emailChange=${encodeURIComponent(result)}#profile`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * GET /auth/email-change/verify
 * Show a confirmation page so bots cannot auto-consume the email-change token.
 */
export function emailChangeVerifyGet(req, res) {
  const token = req.query.token;
  if (!token) {
    return res.redirect(settingsRedirect("invalid"));
  }

  const safeToken = escapeHtml(token);
  const logoSrc = escapeHtml(`${appConfig.BASE_URL || ""}/ics-logo.png`);
  return res.send(`
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Confirm Email Change - Islamic Calendar Sync</title>
  <link rel="icon" type="image/png" href="${logoSrc}">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Roboto:400,500,700,800&display=swap" />
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: "Roboto", "Inter", system-ui, sans-serif;
      background: #f8fafc;
      color: #0f172a;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      position: relative;
      overflow: hidden;
      -webkit-font-smoothing: antialiased;
    }
    body::before {
      content: "";
      position: absolute;
      top: -180px;
      left: 50%;
      transform: translateX(-50%);
      width: 900px;
      height: 600px;
      background: radial-gradient(ellipse at center, rgba(16, 185, 129, 0.16) 0%, transparent 70%);
      pointer-events: none;
    }
    .card {
      position: relative;
      z-index: 1;
      background: #ffffff;
      border: 1px solid rgba(15, 23, 42, 0.08);
      border-radius: 20px;
      padding: 40px 32px 32px;
      max-width: 440px;
      width: 100%;
      text-align: center;
      box-shadow: 0 24px 64px rgba(15, 23, 42, 0.12);
    }
    .logo {
      width: 64px;
      height: 64px;
      object-fit: contain;
      margin: 0 auto 12px;
    }
    .brand {
      font-size: 0.95rem;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 18px;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 0.8125rem;
      font-weight: 600;
      color: #059669;
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.25);
      border-radius: 100px;
      padding: 5px 14px;
      margin-bottom: 18px;
    }
    h1 {
      color: #0f172a;
      font-size: 1.85rem;
      font-weight: 800;
      letter-spacing: -0.03em;
      line-height: 1.15;
      margin-bottom: 12px;
    }
    .accent {
      background: linear-gradient(135deg, #10b981, #34d399);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .lead {
      color: #475569;
      font-size: 1rem;
      line-height: 1.6;
      margin-bottom: 28px;
    }
    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      background: #10b981;
      color: #fff;
      border: 1.5px solid #10b981;
      padding: 14px 32px;
      font-family: inherit;
      font-size: 1rem;
      font-weight: 600;
      border-radius: 50px;
      cursor: pointer;
      transition: background 0.18s, transform 0.18s, box-shadow 0.18s, border-color 0.18s;
    }
    button:hover {
      background: #059669;
      border-color: #059669;
      transform: translateY(-2px);
      box-shadow: 0 6px 20px rgba(16, 185, 129, 0.35);
    }
    button:active {
      transform: translateY(0);
    }
    .security-note {
      margin-top: 20px;
      font-size: 0.8125rem;
      line-height: 1.5;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="card">
    <img class="logo" src="${logoSrc}" alt="Islamic Calendar Sync" width="64" height="64">
    <p class="brand">Islamic Calendar Sync</p>
    <span class="badge">Mailbox confirmation</span>
    <h1>Confirm your <span class="accent">new email</span></h1>
    <p class="lead">Click the button below to finish changing the email on your Islamic Calendar Sync account.</p>
    <form action="/api/auth/email-change/confirm" method="POST">
      <input type="hidden" name="token" value="${safeToken}">
      <button type="submit">Confirm email change</button>
    </form>
    <p class="security-note">This link expires in 60 minutes. If you did not request this change, close this page.</p>
  </div>
</body>
</html>
  `);
}

/**
 * POST /auth/email-change/confirm
 * Apply the pending email change. Does not issue a login cookie.
 */
export async function emailChangeConfirmPost(req, res) {
  try {
    const token = req.body?.token;
    if (!token || typeof token !== "string") {
      return res.redirect(settingsRedirect("invalid"));
    }

    const user = await UserDOA.findUserByEmailChangeTokenHash(hashEmailChangeToken(token));
    if (!user) {
      return res.redirect(settingsRedirect("invalid"));
    }

    const expiresAt = user.emailChangeExpiresAt
      ? new Date(user.emailChangeExpiresAt)
      : null;
    if (!user.pendingEmail || !expiresAt || Date.now() >= expiresAt.getTime()) {
      await UserDOA.clearEmailChangeRequest(user.userId);
      return res.redirect(settingsRedirect("expired"));
    }

    const googleDisconnected = wasGoogleLinked(user);
    const result = await UserDOA.confirmEmailChange(user.userId);
    if (!result.ok) {
      if (result.reason === "taken") {
        await UserDOA.clearEmailChangeRequest(user.userId);
        return res.redirect(settingsRedirect("taken"));
      }
      return res.redirect(settingsRedirect("invalid"));
    }

    return res.redirect(settingsRedirect(googleDisconnected ? "confirmed-google" : "confirmed"));
  } catch {
    return res.redirect(settingsRedirect("invalid"));
  }
}
