import UserDOA from "../../model/db/doa/UserDOA.js";
import { emailRegex } from "../../Constants.js";
import { normalizeEmail } from "../../util/Normalize.js";
import { appConfig } from "../../Config.js";
import {
  sendEmailChangeConfirmation,
  sendEmailChangeNotice,
} from "../../services/SmtpMailer.js";
import {
  EMAIL_CHANGE_TTL_MS,
  createEmailChangeToken,
  hashEmailChangeToken,
} from "../../util/EmailChangeToken.js";

function isEmailTakenByAnotherUser(user, currentUserId) {
  return Boolean(user && user.userId !== currentUserId);
}

function buildChangedProfileUpdates(currentUser, body) {
  const { name, language, hanafi, use24HourTime, showArabicEventText } = body ?? {};
  const updates = {};

  if (name !== undefined && name !== (currentUser?.name ?? "")) {
    updates.name = name;
  }
  if (language !== undefined && language !== (currentUser?.language ?? null)) {
    updates.language = language;
  }
  if (hanafi !== undefined && !!hanafi !== !!currentUser?.hanafi) {
    updates.hanafi = !!hanafi;
  }
  if (use24HourTime !== undefined && !!use24HourTime !== !!currentUser?.use24HourTime) {
    updates.use24hourtime = !!use24HourTime;
  }
  if (
    showArabicEventText !== undefined &&
    !!showArabicEventText !== (currentUser?.showArabicEventText !== false)
  ) {
    updates.showarabiceventtext = !!showArabicEventText;
  }

  return updates;
}

async function getEmailChangeIntent(user, email) {
  if (email === undefined) {
    return { type: "none" };
  }

  const normalizedEmail = normalizeEmail(email);
  const currentEmail = normalizeEmail(user.email);

  if (!emailRegex.test(normalizedEmail)) {
    return { type: "error", status: 400, message: "Invalid email format." };
  }

  if (normalizedEmail === currentEmail) {
    const currentUser = await UserDOA.findById(user.userId);
    if (currentUser?.pendingEmail) {
      return { type: "cancel" };
    }
    return { type: "none" };
  }

  if (isEmailTakenByAnotherUser(await UserDOA.getUserByEmail(normalizedEmail), user.userId)) {
    return { type: "error", status: 400, message: "Email already in use." };
  }
  if (isEmailTakenByAnotherUser(await UserDOA.findUserByPendingEmail(normalizedEmail), user.userId)) {
    return { type: "error", status: 400, message: "Email already in use." };
  }

  return { type: "request", pendingEmail: normalizedEmail };
}

async function requestEmailChange(user, pendingEmail) {
  const token = createEmailChangeToken();
  const tokenHash = hashEmailChangeToken(token);
  const expiresAt = new Date(Date.now() + EMAIL_CHANGE_TTL_MS);
  const updatedUser = await UserDOA.setEmailChangeRequest(
    user.userId,
    pendingEmail,
    tokenHash,
    expiresAt,
  );

  const confirmLink = `${appConfig.API_PUBLIC_URL}/api/auth/email-change/verify?token=${encodeURIComponent(token)}`;
  try {
    await sendEmailChangeConfirmation({
      toEmail: pendingEmail,
      confirmLink,
    });
    await sendEmailChangeNotice({
      toEmail: user.email,
      newEmail: pendingEmail,
    });
  } catch {
    await UserDOA.clearEmailChangeRequest(user.userId);
    return { ok: false };
  }

  return { ok: true, user: updatedUser };
}

export default async function UpdateCurrentUser(req, res) {
  try {
    const { email } = req.body ?? {};
    const updates = buildChangedProfileUpdates(req.user, req.body);

    const emailChange = await getEmailChangeIntent(req.user, email);
    if (emailChange.type === "error") {
      return res.status(emailChange.status).json({
        success: false,
        message: emailChange.message,
      });
    }

    const user = await UserDOA.updateUser(req.user.userId, updates);

    if (emailChange.type === "cancel") {
      const cancelledUser = await UserDOA.clearEmailChangeRequest(req.user.userId);
      return res.json({
        success: true,
        user: cancelledUser,
        emailChangePending: false,
        message: "Pending email change cancelled.",
      });
    }

    if (emailChange.type === "request") {
      const result = await requestEmailChange(req.user, emailChange.pendingEmail);
      if (!result.ok) {
        return res.status(500).json({
          success: false,
          message: "Failed to send email change confirmation.",
        });
      }

      return res.json({
        success: true,
        user: result.user,
        emailChangePending: true,
        message: "Check the new email to confirm the change. A notice was also sent to your current email.",
      });
    }

    return res.json({ success: true, user });
  } catch {
    return res.status(500).json({ success: false, message: "Failed to update user profile." });
  }
}
