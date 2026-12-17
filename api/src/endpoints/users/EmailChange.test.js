import { jest } from "@jest/globals";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";
process.env.JWT_ALGORITHM = process.env.JWT_ALGORITHM || "HS256";

const findUserByEmailChangeTokenHash = jest.fn();
const confirmEmailChange = jest.fn();
const clearEmailChangeRequest = jest.fn();

jest.unstable_mockModule("../../model/db/doa/UserDOA.js", () => ({
  default: {
    findUserByEmailChangeTokenHash,
    confirmEmailChange,
    clearEmailChangeRequest,
  },
}));

const { emailChangeVerifyGet, emailChangeConfirmPost } = await import("./EmailChange.js");
const { hashEmailChangeToken } = await import("../../util/EmailChangeToken.js");

describe("EmailChange", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.APP_BASE_URL = "https://app.example.com";
  });

  function makeRes() {
    return {
      json: jest.fn().mockReturnThis(),
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
      redirect: jest.fn().mockReturnThis(),
      cookie: jest.fn().mockReturnThis(),
    };
  }

  test("verify page renders a confirm form and does not consume the token", async () => {
    findUserByEmailChangeTokenHash.mockResolvedValue({
      userId: 7,
      authProviderTypeId: 4,
      googleSubject: null,
    });
    const req = { query: { token: "abc123" } };
    const res = makeRes();

    await emailChangeVerifyGet(req, res);

    expect(res.send).toHaveBeenCalledTimes(1);
    const html = res.send.mock.calls[0][0];
    expect(html).toContain("/api/auth/email-change/confirm");
    expect(html).toContain("abc123");
    expect(html).toContain("Confirm email change");
    expect(html).not.toContain("Confirm and sign in with Google");
    expect(findUserByEmailChangeTokenHash).toHaveBeenCalledWith(hashEmailChangeToken("abc123"));
    expect(confirmEmailChange).not.toHaveBeenCalled();
    expect(res.cookie).not.toHaveBeenCalled();
  });

  test("verify page asks a Google account to choose a sign-in method", async () => {
    findUserByEmailChangeTokenHash.mockResolvedValue({
      userId: 7,
      authProviderTypeId: 1,
      googleSubject: "google-sub-1",
    });
    const req = { query: { token: "abc123" } };
    const res = makeRes();

    await emailChangeVerifyGet(req, res);

    const html = res.send.mock.calls[0][0];
    expect(html).toContain("Confirm and sign in with Google");
    expect(html).toContain('class="google-mark"');
    expect(html).toContain("Confirm and use email sign-in");
    expect(html).toContain('name="mode" value="google"');
    expect(html).toContain('name="mode" value="email"');
    expect(confirmEmailChange).not.toHaveBeenCalled();
  });

  test("verify redirects when the token is missing", () => {
    const req = { query: {} };
    const res = makeRes();

    emailChangeVerifyGet(req, res);

    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining("/settings?emailChange=invalid"),
    );
  });

  test("confirm applies a valid pending email change without issuing a login cookie", async () => {
    const token = "valid-token";
    findUserByEmailChangeTokenHash.mockResolvedValue({
      userId: 7,
      pendingEmail: "new@example.com",
      emailChangeExpiresAt: new Date(Date.now() + 60_000),
    });
    confirmEmailChange.mockResolvedValue({
      ok: true,
      user: { userId: 7, email: "new@example.com" },
    });

    const req = { body: { token } };
    const res = makeRes();

    await emailChangeConfirmPost(req, res);

    expect(findUserByEmailChangeTokenHash).toHaveBeenCalledWith(hashEmailChangeToken(token));
    expect(confirmEmailChange).toHaveBeenCalledWith(7, { disconnectGoogle: false });
    expect(res.cookie).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining("/settings?emailChange=confirmed"),
    );
  });

  test("confirm disconnects Google when email sign-in is chosen", async () => {
    const token = "google-token";
    findUserByEmailChangeTokenHash.mockResolvedValue({
      userId: 7,
      pendingEmail: "new@gmail.com",
      emailChangeExpiresAt: new Date(Date.now() + 60_000),
      googleSubject: "google-sub-1",
      authProviderTypeId: 1,
    });
    confirmEmailChange.mockResolvedValue({
      ok: true,
      user: { userId: 7, email: "new@gmail.com", googleSubject: null },
    });

    const req = { body: { token, mode: "email" } };
    const res = makeRes();

    await emailChangeConfirmPost(req, res);

    expect(confirmEmailChange).toHaveBeenCalledWith(7, { disconnectGoogle: true });
    expect(res.cookie).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining("/settings?emailChange=confirmed-google"),
    );
  });

  test("confirm keeps Google and starts Google sign-in when that choice is selected", async () => {
    const token = "google-token";
    findUserByEmailChangeTokenHash.mockResolvedValue({
      userId: 7,
      pendingEmail: "new@example.com",
      emailChangeExpiresAt: new Date(Date.now() + 60_000),
      googleSubject: "google-sub-1",
      authProviderTypeId: 1,
    });
    confirmEmailChange.mockResolvedValue({
      ok: true,
      user: { userId: 7, email: "new@example.com", googleSubject: "google-sub-1" },
    });

    const req = { body: { token, mode: "google" } };
    const res = makeRes();

    await emailChangeConfirmPost(req, res);

    expect(confirmEmailChange).toHaveBeenCalledWith(7, { disconnectGoogle: false });
    expect(res.cookie).toHaveBeenCalledWith(
      "google_link",
      expect.any(String),
      expect.objectContaining({ httpOnly: true, path: "/api/auth/google" }),
    );
    expect(res.redirect).toHaveBeenCalledWith("/api/auth/google/link");
  });

  test("confirm rejects an expired token", async () => {
    findUserByEmailChangeTokenHash.mockResolvedValue({
      userId: 7,
      pendingEmail: "new@example.com",
      emailChangeExpiresAt: new Date(Date.now() - 1000),
    });
    clearEmailChangeRequest.mockResolvedValue({});

    const req = { body: { token: "expired-token" } };
    const res = makeRes();

    await emailChangeConfirmPost(req, res);

    expect(clearEmailChangeRequest).toHaveBeenCalledWith(7);
    expect(confirmEmailChange).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining("/settings?emailChange=expired"),
    );
  });

  test("confirm rejects a reused or unknown token", async () => {
    findUserByEmailChangeTokenHash.mockResolvedValue(null);
    const req = { body: { token: "used-token" } };
    const res = makeRes();

    await emailChangeConfirmPost(req, res);

    expect(confirmEmailChange).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining("/settings?emailChange=invalid"),
    );
  });

  test("confirm rejects a token when the pending email was taken after the request", async () => {
    findUserByEmailChangeTokenHash.mockResolvedValue({
      userId: 7,
      pendingEmail: "new@example.com",
      emailChangeExpiresAt: new Date(Date.now() + 60_000),
    });
    confirmEmailChange.mockResolvedValue({ ok: false, reason: "taken" });
    clearEmailChangeRequest.mockResolvedValue({});

    const req = { body: { token: "taken-token" } };
    const res = makeRes();

    await emailChangeConfirmPost(req, res);

    expect(clearEmailChangeRequest).toHaveBeenCalledWith(7);
    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining("/settings?emailChange=taken"),
    );
  });
});
