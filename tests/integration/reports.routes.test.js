import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import jwt from "jsonwebtoken";

import { buildTestApp } from "../helpers/testApp.js";
import { hasTestDb, connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/testDb.js";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-only-secret";

const app = buildTestApp();

const signToken = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "1h" });
const headToken = signToken({ id: "000000000000000000000021", role: "head", qindeessaa: "foddaa1" });
const hrToken = signToken({ id: "000000000000000000000022", role: "hr" });

const validReportFields = {
  coordinatorName: "Amanuel Tesfaye",
  coordinatorDate: "2026-01-15",
  signature: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
  services: JSON.stringify([{ sector: "Health", peopleServed: "12" }]),
};

before(async () => {
  await connectTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

after(async () => {
  await disconnectTestDb();
});

describe("Report route access control and file validation — DB-free", () => {
  test("only 'hr' can list reports", async () => {
    const asHead = await request(app).get("/api/reports").set("Authorization", `Bearer ${headToken}`);
    assert.equal(asHead.status, 403);
  });

  test("rejects a disallowed file type on upload", async () => {
    const res = await request(app)
      .post("/api/reports")
      .set("Authorization", `Bearer ${headToken}`)
      .field(validReportFields)
      .attach("uploadedFile", Buffer.from("malicious"), "payload.exe");
    assert.equal(res.status, 400);
  });

  test("allows a pdf attachment through the file filter", async () => {
    const res = await request(app)
      .post("/api/reports")
      .set("Authorization", `Bearer ${headToken}`)
      .field(validReportFields)
      .attach("uploadedFile", Buffer.from("%PDF-1.4 fake"), "report.pdf");
    // Not asserting 201 here since it depends on Cloudinary credentials;
    // the point of this test is that it does NOT get rejected as an
    // unsupported file type.
    assert.notEqual(res.status, 400);
  });

  test("rejects a report submission missing required fields", async () => {
    const res = await request(app)
      .post("/api/reports")
      .set("Authorization", `Bearer ${headToken}`)
      .field("coordinatorDate", "2026-01-01");
    assert.equal(res.status, 400);
  });
});

describe("Report creation and pagination (require a database + Cloudinary credentials)", () => {
  test("a submitted report is retrievable and paginated correctly", async (t) => {
    if (!hasTestDb()) {
      t.skip("TEST_MONGO_URI not set — skipping DB-dependent test. See .env.test.example.");
      return;
    }
    if (!process.env.CLOUDINARY_API_KEY) {
      t.skip("CLOUDINARY_API_KEY not set — report creation uploads to Cloudinary, skipping.");
      return;
    }

    const created = await request(app)
      .post("/api/reports")
      .set("Authorization", `Bearer ${headToken}`)
      .field(validReportFields);
    assert.equal(created.status, 201);

    const list = await request(app).get("/api/reports?page=1&limit=10").set("Authorization", `Bearer ${hrToken}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.pagination.total, 1);
    assert.equal(list.body.data.length, 1);
  });
});
