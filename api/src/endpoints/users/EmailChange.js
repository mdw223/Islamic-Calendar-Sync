import UserDOA from "../../model/db/doa/UserDOA.js";
import { appConfig } from "../../Config.js";
import { hashEmailChangeToken } from "../../util/EmailChangeToken.js";
import { AuthProviderTypeId } from "../../Constants.js";
import { setGoogleLinkCookie } from "../../util/GoogleLinkCookie.js";

// OR covers both Google states the confirm page must ask about:
// a bound account (GoogleSubject set) and a legacy Google account whose
// subject is still empty. AND would miss that unbound Google row and
// hide the choice to stay with Google or switch to email sign-in.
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

function confirmForms(safeToken, googleLinked) {
  if (!googleLinked) {
    return `
    <form action="/api/auth/email-change/confirm" method="POST">
      <input type="hidden" name="token" value="${safeToken}">
      <button type="submit">Confirm email change</button>
    </form>`;
  }

  return `
    <form action="/api/auth/email-change/confirm" method="POST">
      <input type="hidden" name="token" value="${safeToken}">
      <input type="hidden" name="mode" value="google">
      <button class="google" type="submit"><span class="google-mark" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="18" height="18"><path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"/><path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"/><path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z"/><path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z"/></svg></span>Confirm and sign in with Google</button>
    </form>
    <form action="/api/auth/email-change/confirm" method="POST">
      <input type="hidden" name="token" value="${safeToken}">
      <input type="hidden" name="mode" value="email">
      <button class="secondary" type="submit">Confirm and use email sign-in</button>
    </form>`;
}

/**
 * GET /auth/email-change/verify
 * Show a confirmation page so bots cannot auto-consume the email-change token.
 * A Google-linked account is asked to stay with Google or switch to email.
 */
export async function emailChangeVerifyGet(req, res) {
  const token = req.query.token;
  if (!token || typeof token !== "string") {
    return res.redirect(settingsRedirect("invalid"));
  }

  let googleLinked = false;
  try {
    const user = await UserDOA.findUserByEmailChangeTokenHash(hashEmailChangeToken(token));
    googleLinked = wasGoogleLinked(user);
  } catch {
    googleLinked = false;
  }

  const safeToken = escapeHtml(token);
  const lead = googleLinked
    ? "This account signs in with Google. Confirm the new email, then choose how to sign in. The Google account can use a different address from your Islamic Calendar Sync email."
    : "Click the button below to finish changing the email on your Islamic Calendar Sync account.";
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
    button.secondary {
      margin-top: 12px;
      background: #ffffff;
      color: #0f172a;
      border-color: rgba(15, 23, 42, 0.18);
    }
    button.secondary:hover {
      background: #f8fafc;
      color: #0f172a;
      border-color: rgba(15, 23, 42, 0.28);
      box-shadow: none;
    }
    button.google {
      gap: 10px;
    }
    .google-mark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      background: #fff;
      border-radius: 50%;
      flex-shrink: 0;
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
    <p class="lead">${lead}</p>
    ${confirmForms(safeToken, googleLinked)}
    <p class="security-note">This link expires in 60 minutes. If you did not request this change, close this page.</p>
  </div>
</body>
</html>
  `);
}

/**
 * POST /auth/email-change/confirm
 * Apply the pending email change. Does not issue a login cookie.
 * mode=google keeps Google connected and starts Google sign-in.
 * mode=email disconnects Google. Any other mode leaves the sign-in method as it is.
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

    const mode = req.body?.mode;
    const googleLinked = wasGoogleLinked(user);
    const disconnectGoogle = mode === "email" && googleLinked;
    const continueWithGoogle = mode === "google" && googleLinked;
    const result = await UserDOA.confirmEmailChange(user.userId, { disconnectGoogle });
    if (!result.ok) {
      if (result.reason === "taken") {
        await UserDOA.clearEmailChangeRequest(user.userId);
        return res.redirect(settingsRedirect("taken"));
      }
      return res.redirect(settingsRedirect("invalid"));
    }

    if (continueWithGoogle) {
      setGoogleLinkCookie(res, user.userId);
      return res.redirect("/api/auth/google/link");
    }

    return res.redirect(settingsRedirect(disconnectGoogle ? "confirmed-google" : "confirmed"));
  } catch {
    return res.redirect(settingsRedirect("invalid"));
  }
}
