import { getConnection, query } from "../../db/DBConnection.js";
import { User } from "../../models/User.js";
import { AuthProviderTypeId } from "../../../Constants.js";
import { normalizeEmail } from "../../../util/Normalize.js";

function normalizedEmailOrNull(value) {
  if (value == null) return null;
  const normalized = normalizeEmail(value);
  return normalized || null;
}

/**
 * Data access layer for the USER table.
 * Returns User objects (camelCase) via User.fromRow.
 */
export default class UserDOA {
  /**
   * Get user by email address.
   * @param {string} email
   * @returns {Promise<ReturnType<User.fromRow>|null>}
   */
  static async getUserByEmail(email) {
    const result = await query(
      `SELECT * FROM "User" WHERE email = $1`,
      [normalizedEmailOrNull(email)],
    );
    const row = result.rows[0];
    return row ? User.fromRow(row) : null;
  }

  /**
   * Get user by Google OpenID subject.
   * @param {string} googleSubject
   * @returns {Promise<ReturnType<User.fromRow>|null>}
   */
  static async getUserByGoogleSubject(googleSubject) {
    const result = await query(
      `SELECT * FROM "User" WHERE googlesubject = $1`,
      [googleSubject],
    );
    const row = result.rows[0];
    return row ? User.fromRow(row) : null;
  }

  /**
   * Get user by ID.
   * @param {number} userId
   * @returns {Promise<ReturnType<User.fromRow>|null>}
   */
  static async findById(userId) {
    const result = await query(
      `SELECT * FROM "User" WHERE userid = $1`,
      [userId],
    );
    const row = result.rows[0];
    return row ? User.fromRow(row) : null;
  }

  static async findAuthProviderName(userId) {
    const result = await query(
      `SELECT apt.name
       FROM "User" u
       JOIN authprovidertype apt ON apt.authprovidertypeid = u.authprovidertypeid
       WHERE u.userid = $1`,
      [userId],
    );
    return result.rows[0]?.name ?? null;
  }

  /**
   * Create a new user with minimal fields (Email, Name).
   * Defaults to Email auth provider type.
   * @param {{ email: string, name: string, authProviderTypeId?: number, googleSubject?: string|null }} userData
   * @returns {Promise<ReturnType<User.fromRow>>}
   */
  static async createUser({ email, name, authProviderTypeId = 4, googleSubject = null }) {
    const result = await query(
      `INSERT INTO "User" (email, name, authprovidertypeid, googlesubject, createdat, updatedat)
       VALUES ($1, $2, $3, $4, NOW(), NOW())
       RETURNING *`,
      [normalizedEmailOrNull(email), name, authProviderTypeId, googleSubject],
    );
    return User.fromRow(result.rows[0]);
  }

  /**
   * Generic update for arbitrary user fields (keys in snake_case for DB).
   * @param {number} userId
   * @param {Record<string, any>} fields
   * @returns {Promise<ReturnType<User.fromRow>|null>}
   */
  static async updateUser(userId, fields) {
    const keys = Object.keys(fields);
    if (keys.length === 0) {
      return this.findById(userId);
    }

    const normalizedFields = { ...fields };
    if ("email" in normalizedFields) {
      normalizedFields.email = normalizedEmailOrNull(normalizedFields.email);
    }
    if ("pendingemail" in normalizedFields) {
      normalizedFields.pendingemail = normalizedEmailOrNull(normalizedFields.pendingemail);
    }

    const setClauses = keys.map(
      (key, index) => `${key} = $${index + 2}`,
    );

    const values = keys.map((k) => normalizedFields[k]);

    await query(
      `UPDATE "User"
       SET ${setClauses.join(", ")}, updatedat = NOW()
       WHERE userid = $1`,
      [userId, ...values],
    );

    return this.findById(userId);
  }

  static async updateLastLogin(userId, lastLogin = new Date()) {
    return this.updateUser(userId, { lastlogin: lastLogin });
  }

  static async updateLanguage(userId, language) {
    return this.updateUser(userId, { language });
  }

  static async updateGeneratedYearsRange(userId, start, end) {
    return this.updateUser(userId, {
      generatedyearsstart: start,
      generatedyearsend: end,
    });
  }

  static async updatePrayerConfiguration(userId, start, end) {
    return this.updateUser(userId, {
      prayerconfigurationstart: start,
      prayerconfigurationend: end,
    });
  }

  static async updateCalculationSettings(
    userId,
    calculationMethodId,
    hanafi,
  ) {
    return this.updateUser(userId, {
      calculationmethodid: calculationMethodId,
      hanafi,
    });
  }

  static async updateSalt(userId, salt) {
    return this.updateUser(userId, { salt });
  }

  static async deleteUser(userId) {
    const result = await query(
      `DELETE FROM "User" WHERE userid = $1`,
      [userId],
    );
    return result.rowCount > 0;
  }

  /**
   * @param {string} tokenHash
   * @returns {Promise<ReturnType<User.fromRow>|null>}
   */
  static async findUserByEmailChangeTokenHash(tokenHash) {
    const result = await query(
      `SELECT * FROM "User" WHERE emailchangetokenhash = $1`,
      [tokenHash],
    );
    const row = result.rows[0];
    return row ? User.fromRow(row) : null;
  }

  /**
   * @param {string} pendingEmail
   * @returns {Promise<ReturnType<User.fromRow>|null>}
   */
  static async findUserByPendingEmail(pendingEmail) {
    const result = await query(
      `SELECT * FROM "User" WHERE pendingemail = $1`,
      [normalizedEmailOrNull(pendingEmail)],
    );
    const row = result.rows[0];
    return row ? User.fromRow(row) : null;
  }

  /**
   * Replace any earlier pending email change for this user.
   * @param {number} userId
   * @param {string} pendingEmail
   * @param {string} tokenHash
   * @param {Date} expiresAt
   * @returns {Promise<ReturnType<User.fromRow>|null>}
   */
  static async setEmailChangeRequest(userId, pendingEmail, tokenHash, expiresAt) {
    await query(
      `UPDATE "User"
       SET pendingemail = $2,
           emailchangetokenhash = $3,
           emailchangeexpiresat = $4,
           updatedat = NOW()
       WHERE userid = $1`,
      [userId, normalizedEmailOrNull(pendingEmail), tokenHash, expiresAt],
    );
    return this.findById(userId);
  }

  /**
   * @param {number} userId
   * @returns {Promise<ReturnType<User.fromRow>|null>}
   */
  static async clearEmailChangeRequest(userId) {
    await query(
      `UPDATE "User"
       SET pendingemail = NULL,
           emailchangetokenhash = NULL,
           emailchangeexpiresat = NULL,
           updatedat = NOW()
       WHERE userid = $1`,
      [userId],
    );
    return this.findById(userId);
  }

  /**
   * Apply a pending email change if it is still valid and unused.
   * Google is disconnected only when disconnectGoogle is true.
   * @param {number} userId
   * @param {{ disconnectGoogle?: boolean }} [options]
   * @returns {Promise<{ ok: true, user: ReturnType<User.fromRow> } | { ok: false, reason: "invalid" | "taken" }>}
   */
  static async confirmEmailChange(userId, { disconnectGoogle = false } = {}) {
    const connection = await getConnection();
    try {
      await connection.query("BEGIN");

      const current = await connection.query(
        `SELECT pendingemail, emailchangeexpiresat, googlesubject, authprovidertypeid
         FROM "User"
         WHERE userid = $1
         FOR UPDATE`,
        [userId],
      );
      const row = current.rows[0];
      const pendingEmail = normalizedEmailOrNull(row?.pendingemail);
      const expiresAt = row?.emailchangeexpiresat
        ? new Date(row.emailchangeexpiresat)
        : null;

      if (!pendingEmail || !expiresAt || expiresAt.getTime() <= Date.now()) {
        await connection.query("ROLLBACK");
        return { ok: false, reason: "invalid" };
      }

      const taken = await connection.query(
        `SELECT userid
         FROM "User"
         WHERE email = $1 AND userid <> $2
         LIMIT 1`,
        [pendingEmail, userId],
      );
      if (taken.rowCount > 0) {
        await connection.query("ROLLBACK");
        return { ok: false, reason: "taken" };
      }

      const googleLinked =
        Boolean(row?.googlesubject) ||
        Number(row?.authprovidertypeid) === AuthProviderTypeId.GOOGLE;
      const shouldDisconnect = Boolean(disconnectGoogle) && googleLinked;

      await connection.query(
        `UPDATE "User"
         SET email = pendingemail,
             pendingemail = NULL,
             emailchangetokenhash = NULL,
             emailchangeexpiresat = NULL,
             googlesubject = CASE WHEN $2 THEN NULL ELSE googlesubject END,
             authprovidertypeid = CASE
               WHEN $2 THEN $3
               ELSE authprovidertypeid
             END,
             updatedat = NOW()
         WHERE userid = $1`,
        [userId, shouldDisconnect, AuthProviderTypeId.EMAIL],
      );

      await connection.query("COMMIT");
      return { ok: true, user: await this.findById(userId) };
    } catch (err) {
      await connection.query("ROLLBACK");
      throw err;
    } finally {
      connection.release();
    }
  }
}
