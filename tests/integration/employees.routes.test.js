import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import jwt from "jsonwebtoken";

import { buildTestApp } from "../helpers/testApp.js";
import { hasTestDb, connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/testDb.js";
import Employee from "../../src/models/Employee.js";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-only-secret";

const app = buildTestApp();

const signToken = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "1h" });
const headAId = "000000000000000000000011";
const headBId = "000000000000000000000012";
const headAToken = signToken({ id: headAId, role: "head", qindeessaa: "foddaa1" });
const headBToken = signToken({ id: headBId, role: "head", qindeessaa: "foddaa2" });

before(async () => {
  await connectTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

after(async () => {
  await disconnectTestDb();
});

describe("Employee validation — DB-free", () => {
  test("rejects an empty employee name", async () => {
    const res = await request(app)
      .post("/api/employees")
      .set("Authorization", `Bearer ${headAToken}`)
      .send({ name: "" });
    assert.equal(res.status, 400);
  });

  test("requires authentication", async () => {
    const res = await request(app).post("/api/employees").send({ name: "Someone" });
    assert.equal(res.status, 401);
  });
});

describe("Employee ownership scoping (requires a database)", () => {
  test("a head can only see and delete their own employees", async (t) => {
    if (!hasTestDb()) {
      t.skip("TEST_MONGO_URI not set — skipping DB-dependent test. See .env.test.example.");
      return;
    }

    const createA = await request(app)
      .post("/api/employees")
      .set("Authorization", `Bearer ${headAToken}`)
      .send({ name: "Employee Owned By A" });
    assert.equal(createA.status, 201);

    const createB = await request(app)
      .post("/api/employees")
      .set("Authorization", `Bearer ${headBToken}`)
      .send({ name: "Employee Owned By B" });
    assert.equal(createB.status, 201);

    const listA = await request(app).get("/api/employees").set("Authorization", `Bearer ${headAToken}`);
    assert.equal(listA.status, 200);
    assert.equal(listA.body.length, 1);
    assert.equal(listA.body[0].name, "Employee Owned By A");

    // Head A must not be able to delete Head B's employee
    const crossDelete = await request(app)
      .delete(`/api/employees/${createB.body._id}`)
      .set("Authorization", `Bearer ${headAToken}`);
    assert.equal(crossDelete.status, 404, "deleting another head's employee should 404, not succeed");

    // Confirm B's employee is still there
    const stillExists = await Employee.findById(createB.body._id);
    assert.ok(stillExists, "employee B should not have been deleted by head A's request");

    // Head A can delete their own employee
    const ownDelete = await request(app)
      .delete(`/api/employees/${createA.body._id}`)
      .set("Authorization", `Bearer ${headAToken}`);
    assert.equal(ownDelete.status, 200);
  });
});
