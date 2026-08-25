import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { registerSchema, loginSchema } from "../../src/validators/authValidators.js";
import { createEmployeeSchema } from "../../src/validators/employeeValidators.js";
import { createReportSchema } from "../../src/validators/reportValidators.js";

describe("registerSchema", () => {
  test("accepts valid input", () => {
    const result = registerSchema.safeParse({
      name: "Amanuel Tesfaye",
      email: "Amanuel@Example.com",
      password: "strongpassword123",
    });
    assert.equal(result.success, true);
    // email is lowercased/trimmed
    assert.equal(result.data.email, "amanuel@example.com");
  });

  test("rejects invalid email", () => {
    const result = registerSchema.safeParse({
      name: "Amanuel",
      email: "not-an-email",
      password: "strongpassword123",
    });
    assert.equal(result.success, false);
  });

  test("rejects short password", () => {
    const result = registerSchema.safeParse({
      name: "Amanuel",
      email: "a@b.com",
      password: "short",
    });
    assert.equal(result.success, false);
  });

  test("rejects 1-character name", () => {
    const result = registerSchema.safeParse({
      name: "A",
      email: "a@b.com",
      password: "strongpassword123",
    });
    assert.equal(result.success, false);
  });

  test("rejects an invalid department code", () => {
    const result = registerSchema.safeParse({
      name: "Amanuel",
      email: "a@b.com",
      password: "strongpassword123",
      qindeessaa: "not-a-real-department",
    });
    assert.equal(result.success, false);
  });
});

describe("loginSchema", () => {
  test("accepts valid input", () => {
    const result = loginSchema.safeParse({ email: "a@b.com", password: "x" });
    assert.equal(result.success, true);
  });

  test("rejects missing password", () => {
    const result = loginSchema.safeParse({ email: "a@b.com", password: "" });
    assert.equal(result.success, false);
  });

  test("rejects malformed email", () => {
    const result = loginSchema.safeParse({ email: "nope", password: "x" });
    assert.equal(result.success, false);
  });
});

describe("createEmployeeSchema", () => {
  test("accepts a valid name and trims it", () => {
    const result = createEmployeeSchema.safeParse({ name: "  Bekele Girma  " });
    assert.equal(result.success, true);
    assert.equal(result.data.name, "Bekele Girma");
  });

  test("rejects an empty name", () => {
    const result = createEmployeeSchema.safeParse({ name: "" });
    assert.equal(result.success, false);
  });

  test("rejects a whitespace-only name", () => {
    const result = createEmployeeSchema.safeParse({ name: "   " });
    assert.equal(result.success, false);
  });
});

describe("createReportSchema", () => {
  const validBase = {
    coordinatorName: "Amanuel Tesfaye",
    coordinatorDate: "2026-01-15",
    signature: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
    services: JSON.stringify([{ sector: "Health", peopleServed: "12" }]),
  };

  test("accepts a valid submission", () => {
    const result = createReportSchema.safeParse(validBase);
    assert.equal(result.success, true);
    assert.equal(Array.isArray(result.data.services), true);
    assert.equal(result.data.services[0].sector, "Health");
  });

  test("rejects missing coordinatorName", () => {
    const { coordinatorName, ...rest } = validBase;
    const result = createReportSchema.safeParse(rest);
    assert.equal(result.success, false);
  });

  test("rejects a signature that isn't an image data URL", () => {
    const result = createReportSchema.safeParse({
      ...validBase,
      signature: "just some text",
    });
    assert.equal(result.success, false);
  });

  test("rejects malformed services JSON", () => {
    const result = createReportSchema.safeParse({
      ...validBase,
      services: "not valid json",
    });
    assert.equal(result.success, false);
  });

  test("coerces extractedTotal from string to number", () => {
    const result = createReportSchema.safeParse({
      ...validBase,
      extractedTotal: "42",
    });
    assert.equal(result.success, true);
    assert.equal(result.data.extractedTotal, 42);
  });

  test("rejects a negative extractedTotal", () => {
    const result = createReportSchema.safeParse({
      ...validBase,
      extractedTotal: "-5",
    });
    assert.equal(result.success, false);
  });

  test("parses extractedPeopleCounts JSON array of numbers", () => {
    const result = createReportSchema.safeParse({
      ...validBase,
      extractedPeopleCounts: JSON.stringify([10, 32]),
    });
    assert.equal(result.success, true);
    assert.deepEqual(result.data.extractedPeopleCounts, [10, 32]);
  });

  test("rejects extractedPeopleCounts with non-number entries", () => {
    const result = createReportSchema.safeParse({
      ...validBase,
      extractedPeopleCounts: JSON.stringify([10, "not a number"]),
    });
    assert.equal(result.success, false);
  });

  test("defaults services to an empty array when omitted", () => {
    const { services, ...rest } = validBase;
    const result = createReportSchema.safeParse(rest);
    assert.equal(result.success, true);
    assert.deepEqual(result.data.services, []);
  });
});
