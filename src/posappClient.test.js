const test = require("node:test");
const assert = require("node:assert/strict");
const { validateDateWindow } = require("./posappClient");

test("accepts a PosApp date window within 30 days and 3 months", () => {
  assert.doesNotThrow(() =>
    validateDateWindow(
      "2026-06-01 00:00:00",
      "2026-06-26 23:59:59",
      new Date("2026-06-26T12:00:00+07:00"),
    ),
  );
});

test("rejects a query window longer than 30 days", () => {
  assert.throws(
    () =>
      validateDateWindow(
        "2026-05-01 00:00:00",
        "2026-06-26 23:59:59",
        new Date("2026-06-26T12:00:00+07:00"),
      ),
    /30 ngay/,
  );
});

test("rejects data older than about three months", () => {
  assert.throws(
    () =>
      validateDateWindow(
        "2026-01-01 00:00:00",
        "2026-01-15 23:59:59",
        new Date("2026-06-26T12:00:00+07:00"),
      ),
    /3 thang/,
  );
});
