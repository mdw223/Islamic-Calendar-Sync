import { jest } from "@jest/globals";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "test-google-client";
process.env.GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "test-google-secret";
process.env.GOOGLE_CALLBACK_URL = process.env.GOOGLE_CALLBACK_URL || "http://localhost/api/auth/google/redirect";

const getUserByEmail = jest.fn();
const getUserByGoogleSubject = jest.fn();
const createUser = jest.fn();
const updateUser = jest.fn();
const updateLastLogin = jest.fn();
const findById = jest.fn();

jest.unstable_mockModule("./model/db/doa/UserDOA.js", () => ({
  default: {
    getUserByEmail,
    getUserByGoogleSubject,
    createUser,
    updateUser,
    updateLastLogin,
    findById,
  },
}));

jest.unstable_mockModule("./model/db/doa/MagicLinkTokenDOA.js", () => ({
  default: {
    replaceUserTokens: jest.fn(),
    getUserTokens: jest.fn(),
    deleteUserTokens: jest.fn(),
  },
}));

jest.unstable_mockModule("./model/db/doa/CalendarProviderDOA.js", () => ({
  default: {},
}));

jest.unstable_mockModule("./services/SmtpMailer.js", () => ({
  sendMagicLinkEmail: jest.fn(),
}));

jest.unstable_mockModule("./services/IslamicEventService.js", () => ({
  generateForNewUser: jest.fn(),
}));

const {
  findOrCreateUserFromGoogleProfile,
  assertMagicLinkAllowed,
  GOOGLE_SIGN_IN_REQUIRED_MESSAGE,
  magicLinkSend,
} = await import("./Passport.js");
const { AuthProviderTypeId } = await import("./Constants.js");

function googleProfile({
  id = "google-sub-1",
  email = "old@gmail.com",
  verified = true,
  displayName = "Ali",
} = {}) {
  return {
    id,
    displayName,
    emails: [{ value: email, verified }],
  };
}

function googleIdToken(claims) {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `e30.${payload}.sig`;
}

describe("Google identity and one sign-in method", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    updateLastLogin.mockResolvedValue({});
    updateUser.mockResolvedValue({});
  });

  test("logs in an existing GoogleSubject even when the Google email no longer matches", async () => {
    getUserByGoogleSubject.mockResolvedValue({
      userId: 7,
      email: "new@example.com",
      googleSubject: "google-sub-1",
    });
    findById.mockResolvedValue({
      userId: 7,
      email: "new@example.com",
      googleSubject: "google-sub-1",
    });

    const user = await findOrCreateUserFromGoogleProfile(
      googleProfile({ email: "old@gmail.com" }),
    );

    expect(getUserByGoogleSubject).toHaveBeenCalledWith("google-sub-1");
    expect(getUserByEmail).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
    expect(user.userId).toBe(7);
    expect(user.email).toBe("new@example.com");
  });

  test("email bind looks up the Google address as provided so the DAO can normalize it", async () => {
    getUserByGoogleSubject.mockResolvedValue(null);
    getUserByEmail.mockResolvedValue({
      userId: 7,
      email: "old@gmail.com",
      googleSubject: null,
    });
    findById.mockResolvedValue({
      userId: 7,
      email: "old@gmail.com",
      googleSubject: "google-sub-1",
    });

    await findOrCreateUserFromGoogleProfile(googleProfile({ email: "Old@Gmail.com" }));

    expect(getUserByEmail).toHaveBeenCalledWith("Old@Gmail.com");
  });

  test("binds GoogleSubject onto an existing verified-email row", async () => {
    getUserByGoogleSubject.mockResolvedValue(null);
    getUserByEmail.mockResolvedValue({
      userId: 7,
      email: "old@gmail.com",
      googleSubject: null,
      authProviderTypeId: AuthProviderTypeId.EMAIL,
    });
    findById.mockResolvedValue({
      userId: 7,
      email: "old@gmail.com",
      googleSubject: "google-sub-1",
    });

    await findOrCreateUserFromGoogleProfile(googleProfile());

    expect(updateUser).toHaveBeenCalledWith(7, {
      googlesubject: "google-sub-1",
      authprovidertypeid: AuthProviderTypeId.GOOGLE,
    });
    expect(createUser).not.toHaveBeenCalled();
  });

  test("creates a Google user when the subject and email are unknown", async () => {
    getUserByGoogleSubject.mockResolvedValue(null);
    getUserByEmail.mockResolvedValue(null);
    createUser.mockResolvedValue({
      userId: 11,
      email: "new@gmail.com",
      googleSubject: "google-sub-2",
    });
    findById.mockResolvedValue({
      userId: 11,
      email: "new@gmail.com",
      googleSubject: "google-sub-2",
    });

    const user = await findOrCreateUserFromGoogleProfile(
      googleProfile({ id: "google-sub-2", email: "New@Gmail.com" }),
    );

    expect(createUser).toHaveBeenCalledWith({
      email: "new@gmail.com",
      name: "Ali",
      authProviderTypeId: AuthProviderTypeId.GOOGLE,
      googleSubject: "google-sub-2",
    });
    expect(user.userId).toBe(11);
  });

  test("rejects a verified email match that is already bound to a different Google subject", async () => {
    getUserByGoogleSubject.mockResolvedValue(null);
    getUserByEmail.mockResolvedValue({
      userId: 7,
      email: "new@gmail.com",
      googleSubject: "google-sub-old",
    });

    await expect(
      findOrCreateUserFromGoogleProfile(
        googleProfile({ id: "google-sub-new", email: "new@gmail.com" }),
      ),
    ).rejects.toThrow("This email is already linked to a different Google account");
    expect(updateUser).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  test("accepts email_verified from the Google ID token when the profile omits it", async () => {
    getUserByGoogleSubject.mockResolvedValue(null);
    getUserByEmail.mockResolvedValue(null);
    createUser.mockResolvedValue({
      userId: 11,
      email: "new@gmail.com",
      googleSubject: "google-sub-2",
    });
    findById.mockResolvedValue({
      userId: 11,
      email: "new@gmail.com",
      googleSubject: "google-sub-2",
    });

    await findOrCreateUserFromGoogleProfile(
      {
        id: "google-sub-2",
        displayName: "Ali",
        emails: [{ value: "new@gmail.com" }],
      },
      googleIdToken({ email: "new@gmail.com", email_verified: true }),
    );

    expect(createUser).toHaveBeenCalledWith({
      email: "new@gmail.com",
      name: "Ali",
      authProviderTypeId: AuthProviderTypeId.GOOGLE,
      googleSubject: "google-sub-2",
    });
  });

  test("rejects an ID token that says the Google email is not verified", async () => {
    getUserByGoogleSubject.mockResolvedValue(null);

    await expect(
      findOrCreateUserFromGoogleProfile(
        {
          id: "google-sub-1",
          displayName: "Ali",
          emails: [{ value: "old@gmail.com" }],
        },
        googleIdToken({ email_verified: false }),
      ),
    ).rejects.toThrow("Google email is not verified");
    expect(createUser).not.toHaveBeenCalled();
  });

  test("fails when the Google profile has no subject identifier", async () => {
    await expect(
      findOrCreateUserFromGoogleProfile(googleProfile({ id: "" })),
    ).rejects.toThrow("Google profile did not include a subject identifier");
    expect(getUserByGoogleSubject).not.toHaveBeenCalled();
  });

  test("refuses magic-link login for a Google-bound user", () => {
    expect(() =>
      assertMagicLinkAllowed({ userId: 7, googleSubject: "google-sub-1" }),
    ).toThrow(GOOGLE_SIGN_IN_REQUIRED_MESSAGE);
    expect(() => assertMagicLinkAllowed({ userId: 8, googleSubject: null })).not.toThrow();
  });

  test("magic-link send returns the Google sign-in message for a bound account", async () => {
    getUserByEmail.mockResolvedValue({
      userId: 7,
      email: "old@gmail.com",
      googleSubject: "google-sub-1",
    });
    const req = { body: { email: "old@gmail.com" } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    const next = jest.fn();

    await magicLinkSend[0](req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: GOOGLE_SIGN_IN_REQUIRED_MESSAGE,
    });
    expect(next).not.toHaveBeenCalled();
  });

  test("rebinds Google after an email-change disconnect when the new verified email matches", async () => {
    getUserByGoogleSubject.mockResolvedValue(null);
    getUserByEmail.mockResolvedValue({
      userId: 7,
      email: "new@gmail.com",
      googleSubject: null,
      authProviderTypeId: AuthProviderTypeId.EMAIL,
    });
    findById.mockResolvedValue({
      userId: 7,
      email: "new@gmail.com",
      googleSubject: "google-sub-new",
    });

    await findOrCreateUserFromGoogleProfile(
      googleProfile({ id: "google-sub-new", email: "new@gmail.com" }),
    );

    expect(updateUser).toHaveBeenCalledWith(7, {
      googlesubject: "google-sub-new",
      authprovidertypeid: AuthProviderTypeId.GOOGLE,
    });
  });

  test("links a different verified Google address onto the email user without changing the app email", async () => {
    getUserByGoogleSubject.mockResolvedValue(null);
    getUserByEmail.mockResolvedValue(null);
    findById
      .mockResolvedValueOnce({
        userId: 7,
        email: "app@example.com",
        googleSubject: null,
        authProviderTypeId: AuthProviderTypeId.EMAIL,
      })
      .mockResolvedValueOnce({
        userId: 7,
        email: "app@example.com",
        googleSubject: "google-sub-new",
        authProviderTypeId: AuthProviderTypeId.GOOGLE,
      });

    const user = await findOrCreateUserFromGoogleProfile(
      googleProfile({ id: "google-sub-new", email: "other@gmail.com" }),
      undefined,
      { linkUserId: 7 },
    );

    expect(updateUser).toHaveBeenCalledWith(7, {
      googlesubject: "google-sub-new",
      authprovidertypeid: AuthProviderTypeId.GOOGLE,
    });
    expect(updateUser.mock.calls[0][1]).not.toHaveProperty("email");
    expect(createUser).not.toHaveBeenCalled();
    expect(user.email).toBe("app@example.com");
  });

  test("links the same verified Google address onto the email user", async () => {
    getUserByGoogleSubject.mockResolvedValue(null);
    getUserByEmail.mockResolvedValue({
      userId: 7,
      email: "app@example.com",
      googleSubject: null,
    });
    findById
      .mockResolvedValueOnce({
        userId: 7,
        email: "app@example.com",
        googleSubject: null,
        authProviderTypeId: AuthProviderTypeId.EMAIL,
      })
      .mockResolvedValueOnce({
        userId: 7,
        email: "app@example.com",
        googleSubject: "google-sub-1",
      });

    const user = await findOrCreateUserFromGoogleProfile(
      googleProfile({ email: "app@example.com" }),
      undefined,
      { linkUserId: 7 },
    );

    expect(createUser).not.toHaveBeenCalled();
    expect(user.email).toBe("app@example.com");
    expect(updateUser).toHaveBeenCalledWith(7, {
      googlesubject: "google-sub-1",
      authprovidertypeid: AuthProviderTypeId.GOOGLE,
    });
  });

  test("replaces an existing Google subject when the link cookie targets that user", async () => {
    getUserByGoogleSubject.mockResolvedValue(null);
    getUserByEmail.mockResolvedValue(null);
    findById
      .mockResolvedValueOnce({
        userId: 7,
        email: "new@example.com",
        googleSubject: "google-sub-old",
        authProviderTypeId: AuthProviderTypeId.GOOGLE,
      })
      .mockResolvedValueOnce({
        userId: 7,
        email: "new@example.com",
        googleSubject: "google-sub-new",
      });

    await findOrCreateUserFromGoogleProfile(
      googleProfile({ id: "google-sub-new", email: "other@gmail.com" }),
      undefined,
      { linkUserId: 7 },
    );

    expect(updateUser).toHaveBeenCalledWith(7, {
      googlesubject: "google-sub-new",
      authprovidertypeid: AuthProviderTypeId.GOOGLE,
    });
    expect(createUser).not.toHaveBeenCalled();
  });

  test("rejects a link when the Google subject belongs to someone else", async () => {
    findById.mockResolvedValue({
      userId: 7,
      email: "app@example.com",
      googleSubject: null,
    });
    getUserByGoogleSubject.mockResolvedValue({
      userId: 8,
      email: "other@gmail.com",
      googleSubject: "google-sub-new",
    });

    await expect(
      findOrCreateUserFromGoogleProfile(
        googleProfile({ id: "google-sub-new", email: "other@gmail.com" }),
        undefined,
        { linkUserId: 7 },
      ),
    ).rejects.toMatchObject({ googleLinkCode: "conflict" });
    expect(updateUser).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  test("rejects a link when the Google address belongs to someone else", async () => {
    findById.mockResolvedValue({
      userId: 7,
      email: "app@example.com",
      googleSubject: null,
    });
    getUserByGoogleSubject.mockResolvedValue(null);
    getUserByEmail.mockResolvedValue({
      userId: 9,
      email: "other@gmail.com",
      googleSubject: null,
    });

    await expect(
      findOrCreateUserFromGoogleProfile(
        googleProfile({ id: "google-sub-new", email: "other@gmail.com" }),
        undefined,
        { linkUserId: 7 },
      ),
    ).rejects.toMatchObject({ googleLinkCode: "conflict" });
    expect(updateUser).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });
});
