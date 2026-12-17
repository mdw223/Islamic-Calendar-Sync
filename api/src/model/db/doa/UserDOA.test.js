import { jest } from "@jest/globals";

const query = jest.fn();

jest.unstable_mockModule("../../db/DBConnection.js", () => ({
  getConnection: jest.fn(),
  query,
}));

const { default: UserDOA } = await import("./UserDOA.js");

describe("UserDOA email normalization", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    query.mockResolvedValue({ rows: [{ userid: 1, email: "old@gmail.com" }] });
  });

  test("looks up users by lowercase trimmed email", async () => {
    await UserDOA.getUserByEmail("  Old@Gmail.com ");
    expect(query).toHaveBeenCalledWith(
      `SELECT * FROM "User" WHERE email = $1`,
      ["old@gmail.com"],
    );
  });

  test("stores new user emails in lowercase", async () => {
    await UserDOA.createUser({
      email: "New@Gmail.com",
      name: "Ali",
      authProviderTypeId: 1,
      googleSubject: "sub-1",
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO"),
      ["new@gmail.com", "Ali", 1, "sub-1"],
    );
  });

  test("normalizes pending email lookups and writes", async () => {
    await UserDOA.findUserByPendingEmail(" Next@Example.com ");
    expect(query).toHaveBeenCalledWith(
      `SELECT * FROM "User" WHERE pendingemail = $1`,
      ["next@example.com"],
    );

    query.mockResolvedValue({ rows: [] });
    await UserDOA.setEmailChangeRequest(1, " Next@Example.com ", "hash", new Date());
    expect(query.mock.calls[1][1][1]).toBe("next@example.com");
  });
});
