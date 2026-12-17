import { jest } from "@jest/globals";

const updateUser = jest.fn();
const findById = jest.fn();
const getUserByEmail = jest.fn();
const findUserByPendingEmail = jest.fn();
const setEmailChangeRequest = jest.fn();
const clearEmailChangeRequest = jest.fn();
const sendEmailChangeConfirmation = jest.fn();
const sendEmailChangeNotice = jest.fn();

jest.unstable_mockModule("../../model/db/doa/UserDOA.js", () => ({
  default: {
    updateUser,
    findById,
    getUserByEmail,
    findUserByPendingEmail,
    setEmailChangeRequest,
    clearEmailChangeRequest,
  },
}));

jest.unstable_mockModule("../../services/SmtpMailer.js", () => ({
  sendEmailChangeConfirmation,
  sendEmailChangeNotice,
}));

const { default: UpdateCurrentUser } = await import("./UpdateCurrentUser.js");
const { hashEmailChangeToken } = await import("../../util/EmailChangeToken.js");

describe("UpdateCurrentUser", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.API_PUBLIC_URL = "https://api.example.com";
    updateUser.mockResolvedValue({ userId: 7, email: "old@example.com", name: "Ali" });
    findById.mockResolvedValue({ userId: 7, email: "old@example.com", pendingEmail: null });
    getUserByEmail.mockResolvedValue(null);
    findUserByPendingEmail.mockResolvedValue(null);
    sendEmailChangeConfirmation.mockResolvedValue({});
    sendEmailChangeNotice.mockResolvedValue({});
  });

  function makeRes() {
    return { json: jest.fn().mockReturnThis(), status: jest.fn().mockReturnThis() };
  }

  test("updates only provided fields and normalizes booleans", async () => {
    updateUser.mockResolvedValue({ userId: 7, name: "Ali" });
    const req = {
      user: { userId: 7 },
      body: {
        name: "Ali",
        hanafi: 1,
        use24HourTime: 0,
        showArabicEventText: 0,
      },
    };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(updateUser).toHaveBeenCalledWith(7, {
      name: "Ali",
      hanafi: true,
      showarabiceventtext: false,
    });
    expect(res.json).toHaveBeenCalledWith({ success: true, user: { userId: 7, name: "Ali" } });
  });

  test("does not write profile fields that match the current user", async () => {
    const currentUser = {
      userId: 7,
      name: "Ali",
      language: "en",
      hanafi: true,
      use24HourTime: false,
      showArabicEventText: true,
    };
    updateUser.mockResolvedValue(currentUser);

    const req = {
      user: currentUser,
      body: {
        name: "Ali",
        language: "en",
        hanafi: 1,
        use24HourTime: 0,
        showArabicEventText: 1,
      },
    };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(updateUser).toHaveBeenCalledWith(7, {});
    expect(res.json).toHaveBeenCalledWith({ success: true, user: currentUser });
  });

  test("writes only the profile fields that changed", async () => {
    const savedUser = { userId: 7, name: "Ali", language: "ar" };
    updateUser.mockResolvedValue(savedUser);

    const req = {
      user: {
        userId: 7,
        name: "Ali",
        language: "en",
        use24HourTime: false,
        showArabicEventText: true,
      },
      body: {
        name: "Ali",
        language: "ar",
        use24HourTime: false,
        showArabicEventText: true,
      },
    };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(updateUser).toHaveBeenCalledWith(7, { language: "ar" });
    expect(res.json).toHaveBeenCalledWith({ success: true, user: savedUser });
  });

  test("returns 500 on failure", async () => {
    updateUser.mockRejectedValue(new Error("boom"));
    const req = { user: { userId: 7 }, body: {} };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: "Failed to update user profile." });
  });

  test("rejects invalid email after normalizing", async () => {
    const req = {
      user: { userId: 7, email: "old@example.com" },
      body: { email: "  not-an-email  " },
    };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: "Invalid email format." });
    expect(updateUser).not.toHaveBeenCalled();
  });

  test("stores a pending email change instead of updating Email", async () => {
    const pendingUser = {
      userId: 7,
      email: "old@example.com",
      pendingEmail: "new@example.com",
    };
    setEmailChangeRequest.mockResolvedValue(pendingUser);

    const req = {
      user: { userId: 7, email: "Old@Example.com" },
      body: { name: "Ali", email: "  New@Example.com  " },
    };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(updateUser).toHaveBeenCalledWith(7, { name: "Ali" });
    expect(setEmailChangeRequest).toHaveBeenCalledTimes(1);
    const [, pendingEmail, tokenHash, expiresAt] = setEmailChangeRequest.mock.calls[0];
    expect(pendingEmail).toBe("new@example.com");
    expect(tokenHash).toHaveLength(64);
    expect(expiresAt).toBeInstanceOf(Date);
    expect(sendEmailChangeConfirmation).toHaveBeenCalledTimes(1);
    expect(sendEmailChangeNotice).toHaveBeenCalledWith({
      toEmail: "Old@Example.com",
      newEmail: "new@example.com",
    });
    const confirmLink = sendEmailChangeConfirmation.mock.calls[0][0].confirmLink;
    expect(confirmLink).toContain("/api/auth/email-change/verify?token=");
    const token = decodeURIComponent(confirmLink.split("token=")[1]);
    expect(hashEmailChangeToken(token)).toBe(tokenHash);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      user: pendingUser,
      emailChangePending: true,
      message: "Check the new email to confirm the change. A notice was also sent to your current email.",
    });
  });

  test("saves profile fields when the submitted email is unchanged", async () => {
    const savedUser = { userId: 7, email: "old@example.com", name: "Ali" };
    updateUser.mockResolvedValue(savedUser);

    const req = {
      user: { userId: 7, email: "Old@Example.com" },
      body: { name: "Ali", email: "  OLD@example.com  " },
    };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(updateUser).toHaveBeenCalledWith(7, { name: "Ali" });
    expect(setEmailChangeRequest).not.toHaveBeenCalled();
    expect(clearEmailChangeRequest).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ success: true, user: savedUser });
  });

  test("cancels a pending change when the current email is submitted", async () => {
    findById.mockResolvedValue({
      userId: 7,
      email: "old@example.com",
      pendingEmail: "new@example.com",
    });
    const cancelledUser = { userId: 7, email: "old@example.com", pendingEmail: null };
    clearEmailChangeRequest.mockResolvedValue(cancelledUser);

    const req = {
      user: { userId: 7, email: "old@example.com" },
      body: { email: "OLD@example.com" },
    };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(clearEmailChangeRequest).toHaveBeenCalledWith(7);
    expect(setEmailChangeRequest).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      user: cancelledUser,
      emailChangePending: false,
      message: "Pending email change cancelled.",
    });
  });

  test("rejects an email already used by another account", async () => {
    getUserByEmail.mockResolvedValue({ userId: 99, email: "taken@example.com" });
    const req = {
      user: { userId: 7, email: "old@example.com" },
      body: { email: "taken@example.com" },
    };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: "Email already in use." });
    expect(setEmailChangeRequest).not.toHaveBeenCalled();
  });

  test("rejects an email already pending on another account", async () => {
    findUserByPendingEmail.mockResolvedValue({ userId: 99, pendingEmail: "taken@example.com" });
    const req = {
      user: { userId: 7, email: "old@example.com" },
      body: { email: "taken@example.com" },
    };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: "Email already in use." });
    expect(setEmailChangeRequest).not.toHaveBeenCalled();
  });

  test("clears the pending change when confirmation email sending fails", async () => {
    setEmailChangeRequest.mockResolvedValue({
      userId: 7,
      email: "old@example.com",
      pendingEmail: "new@example.com",
    });
    sendEmailChangeConfirmation.mockRejectedValue(new Error("smtp down"));
    clearEmailChangeRequest.mockResolvedValue({
      userId: 7,
      email: "old@example.com",
      pendingEmail: null,
    });

    const req = {
      user: { userId: 7, email: "old@example.com" },
      body: { email: "new@example.com" },
    };
    const res = makeRes();

    await UpdateCurrentUser(req, res);

    expect(clearEmailChangeRequest).toHaveBeenCalledWith(7);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: "Failed to send email change confirmation.",
    });
  });
});
