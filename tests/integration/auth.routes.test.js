import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import jwt from "jsonwebtoken";

import { buildTestApp } from "../helpers/testApp.js";
import { hasTestDb, connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/testDb.js";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-only-secret";

const app = buildTestApp();

const signToken = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "1h" });
const headToken = signToken({ id: "000000000000000000000001", role: "head", qindeessaa: "foddaa1" });
const hrToken = signToken({ id: "000000000000000000000002", role: "hr" });

before(async () => {
  await connectTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

after(async () => {
  await disconnectTestDb();
});

describe("Access control (P0) — these run without a database, since middleware rejects before touching it", () => {
  test("unauthenticated register is rejected", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "Someone", email: "someone@example.com", password: "password123" });
    assert.equal(res.status, 401);
  });

  test("a 'head' token cannot register new users", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set("Authorization", `Bearer ${headToken}`)
      .send({ name: "Someone", email: "someone@example.com", password: "password123", role: "hr" });
    assert.equal(res.status, 403);
  });

  test("unauthenticated GET /heads is rejected", async () => {
    const res = await request(app).get("/api/auth/heads");
    assert.equal(res.status, 401);
  });

  test("a 'head' token cannot list or delete other heads", async () => {
    const list = await request(app).get("/api/auth/heads").set("Authorization", `Bearer ${headToken}`);
    assert.equal(list.status, 403);

    const del = await request(app)
      .delete("/api/auth/heads/000000000000000000000099")
      .set("Authorization", `Bearer ${headToken}`);
    assert.equal(del.status, 403);
  });
});

describe("Input validation (P3) — also DB-free, validation runs before any query", () => {
  test("register rejects an invalid email and short password together", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ name: "A B", email: "not-an-email", password: "short" });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors.length >= 2);
  });

  test("login rejects a malformed email", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "nope", password: "x" });
    assert.equal(res.status, 400);
  });
});

describe("Login/register flows (require a database)", () => {
  test("register → login → duplicate register all behave correctly", async (t) => {
    if (!hasTestDb()) {
      t.skip("TEST_MONGO_URI not set — skipping DB-dependent test. See .env.test.example.");
      return;
    }

    const email = "new-hr@example.com";
    const password = "correcthorsebattery";

    const created = await request(app)
      .post("/api/auth/register")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ name: "New HR", email, password, role: "hr" });
    // Note: this hrToken references a user id that doesn't actually exist in
    // the test DB, so roleMiddleware (which only checks the JWT payload, not
    // a DB lookup) allows it through — this test is really exercising the
    // register controller + duplicate-email + DB persistence, not full auth.
    assert.equal(created.status, 201);
    assert.equal(created.body.user.email, email);

    const dup = await request(app)
      .post("/api/auth/register")
      .set("Authorization", `Bearer ${hrToken}`)
      .send({ name: "New HR Again", email, password, role: "hr" });
    assert.equal(dup.status, 409, "duplicate email should be rejected");

    const login = await request(app).post("/api/auth/login").send({ email, password });
    assert.equal(login.status, 200);
    assert.ok(login.body.token, "login should return a JWT");
    assert.equal(login.body.role, "hr");

    const wrongPassword = await request(app)
      .post("/api/auth/login")
      .send({ email, password: "wrongpassword" });
    assert.equal(wrongPassword.status, 401);
  });
});
