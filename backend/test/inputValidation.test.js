import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { validateInput, normalizeInput, validateImageFile } from "../../shared/inputValidation.mjs";

const now = new Date("2026-11-18T12:00:00Z");
const room = {
  roomNumber: "0007", price: 3_500_000, area: 45, length: "", width: "",
  maxPeople: 3, numberBedroom: 2, address: "Đường Nguyễn Thị Minh Khai", description: "",
};
const account = {
  fullname: "Nguyễn Minh Anh", username: "minh.anh", email: "minh@example.test",
  phone_number: "0901234567", password: "A valid password",
};
const tenant = {
  fullname: "Nguyễn Minh Anh", birthday: "2000-02-29", CIDNumber: "000012345678",
  sex: "Female", phone1: "0901234567", email: "minh@example.test",
};
const contract = {
  roomId: "000000000000000000000001", tenantId: "000000000000000000000002",
  startDate: "2026-01-31", endDate: "2026-06-30", deposit: 0, payPer: 1,
};

function rejected(kind, input, field, options = {}) {
  assert.equal(typeof validateInput(kind, input, { now, ...options })[field], "string", `${kind}.${field} must be rejected`);
}

test("room boundaries accept maximum values, retain leading-zero codes and allow blank optional dimensions", () => {
  const input = { ...room, price: "1000000000", area: "10000", maxPeople: "100", numberBedroom: "100", address: "  Địa chỉ hợp lệ  " };
  assert.deepEqual(validateInput("room", input, { now }), {});
  const normalized = normalizeInput("room", input);
  assert.equal(normalized.roomNumber, "0007");
  assert.equal(normalized.length, null);
  assert.equal(normalized.width, null);
  assert.equal(normalized.price, 1_000_000_000);
  assert.equal(normalized.address, "Địa chỉ hợp lệ");
});

test("monetary and numeric room inputs reject blanks, nonfinite values, fractions and values outside approved bounds", () => {
  for (const [field, value] of [
    ["price", ""], ["price", Infinity], ["price", "NaN"], ["price", 1.5], ["price", 1_000_000_001],
    ["area", 0], ["area", 10_001], ["maxPeople", 0], ["maxPeople", 1.5], ["numberBedroom", 101],
    ["length", -1], ["width", 1001], ["price", "0x10"], ["price", []],
  ]) rejected("room", { ...room, [field]: value }, field);
});

test("text fields enforce approved limits without removing Vietnamese text or truncating long values", () => {
  assert.deepEqual(validateInput("tenant", { ...tenant, fullname: "Đ".repeat(100), permanentAddress: "x".repeat(500), note: "x".repeat(2000) }, { now }), {});
  rejected("tenant", { ...tenant, fullname: "Đ".repeat(101) }, "fullname");
  rejected("tenant", { ...tenant, fullname: " \t " }, "fullname");
  rejected("tenant", { ...tenant, permanentAddress: "x".repeat(501) }, "permanentAddress");
  rejected("tenant", { ...tenant, note: "x".repeat(2001) }, "note");
  rejected("tenant", { ...tenant, CIDNumber: "0".repeat(21) }, "CIDNumber");
  const long = "x".repeat(501);
  assert.equal(normalizeInput("room", { ...room, address: long }).address, long);
});

test("signup uses UTF-8 byte length for bcrypt while preserving meaningful password whitespace", () => {
  assert.deepEqual(validateInput("register", { ...account, password: "界".repeat(24) }, { now }), {});
  rejected("register", { ...account, password: "界".repeat(24) + "x" }, "password");
  rejected("register", { ...account, password: "12345" }, "password");
  rejected("register", { ...account, password: "      " }, "password");
  assert.equal(normalizeInput("register", { ...account, password: "  abcd  " }).password, "  abcd  ");
  rejected("register", { ...account, username: "a".repeat(51) }, "username");
});

test("contact validation rejects invalid email and invalid optional secondary phone rather than ignoring it", () => {
  rejected("tenant", { ...tenant, email: "not-an-email" }, "email");
  rejected("tenant", { ...tenant, email: "a".repeat(245) + "@example.test" }, "email");
  rejected("tenant", { ...tenant, phone2: "090" }, "phone2");
  rejected("tenant", { ...tenant, phone1: "090123456x" }, "phone1");
  assert.deepEqual(validateInput("tenant", { ...tenant, phone2: "" }, { now }), {});
  rejected("register", { ...account, phone_number: "1".repeat(16) }, "phone_number");
});

test("calendar validation rejects normalized impossible dates, out-of-range years and reversed booking ranges", () => {
  rejected("booking", { startDate: "2026-02-30", endDate: "2026-03-10" }, "startDate");
  rejected("booking", { startDate: "2025-02-29", endDate: "2025-03-10" }, "startDate");
  rejected("booking", { startDate: "1899-12-31", endDate: "1900-01-01" }, "startDate");
  rejected("booking", { startDate: "2100-01-01", endDate: "2101-01-01" }, "endDate");
  rejected("booking", { startDate: "2026-11-20", endDate: "2026-11-19" }, "endDate");
  assert.deepEqual(validateInput("booking", { startDate: "2028-02-29", endDate: "2028-02-29" }, { now }), {});
});

test("tenant adulthood and contract minimum duration honor calendar boundaries", () => {
  assert.deepEqual(validateInput("tenant", { ...tenant, birthday: "2008-11-18" }, { now }), {});
  rejected("tenant", { ...tenant, birthday: "2008-11-19" }, "birthday");
  assert.deepEqual(validateInput("contract", contract, { now }), {});
  rejected("contract", { ...contract, endDate: "2026-06-29" }, "endDate");
  rejected("contract", { ...contract, startDate: "2026-11-19", endDate: "2027-05-19" }, "startDate");
});

test("meter validation rejects decreasing readings, blank values and excess decimal precision", () => {
  assert.deepEqual(validateInput("meter", { previousIndex: 0, currentIndex: 999_999_998.999 }, { now }), {});
  assert.deepEqual(validateInput("meter", { previousIndex: 999_999_999, currentIndex: 999_999_999 }, { now }), {});
  rejected("meter", { previousIndex: 10, currentIndex: 9 }, "currentIndex");
  rejected("meter", { previousIndex: 0, currentIndex: "" }, "currentIndex");
  rejected("meter", { previousIndex: 0, currentIndex: "Infinity" }, "currentIndex");
  rejected("meter", { previousIndex: 0, currentIndex: 1.2345 }, "currentIndex");
  rejected("meter", { previousIndex: 0, currentIndex: 1_000_000_000 }, "currentIndex");
});

test("collection validates VND integer amounts against the actual remaining balance and payment date", () => {
  assert.deepEqual(validateInput("collection", { amount: 1000, date: "2026-11-18" }, { now, remaining: 1000 }), {});
  rejected("collection", { amount: 1001, date: "2026-11-18" }, "amount", { remaining: 1000 });
  rejected("collection", { amount: 0, date: "2026-11-18" }, "amount");
  rejected("collection", { amount: 1.5, date: "2026-11-18" }, "amount");
  rejected("collection", { amount: 1000, date: "2026-11-19" }, "date");
});

test("optional filters can be cleared but invalid supplied values cannot bypass validation", () => {
  assert.deepEqual(validateInput("roomFilters", { roomStatus: "", area: "", numberBedroom: "", address: "" }, { now }), {});
  assert.deepEqual(validateInput("dateRange", { startDate: null, endDate: "" }, { now }), {});
  rejected("period", { month: 13, year: 2026 }, "month");
  rejected("period", { month: 11, year: "2026oops" }, "year");
  rejected("roomFilters", { roomStatus: { $ne: "disabled" } }, "roomStatus");
  rejected("roomFilters", { area: "Infinity" }, "area");
});

test("record references and enums reject malformed selections without unsafe coercion", () => {
  rejected("contract", { ...contract, roomId: "not-an-object-id" }, "roomId");
  rejected("contract", { ...contract, serviceIds: ["bad-id"] }, "serviceIds");
  rejected("contract", { ...contract, status: "anything" }, "status");
  rejected("room", { ...room, allowMale: "yes" }, "allowMale");
  rejected("room", { ...room, allowMale: "" }, "allowMale");
  rejected("room", { ...room, status: null }, "status");
  rejected("service", { name: "Cleaning", type: "OTHER", price: 1000, active: null }, "active");
  assert.deepEqual(Object.keys(validateInput("register", [], { now })), ["_form"]);
});

test("image metadata accepts approved formats and rejects empty, oversized and disguised file types", () => {
  assert.equal(validateImageFile({ name: "ảnh.webp", type: "image/webp", size: 5 * 1024 * 1024 }), "");
  for (const file of [
    { name: "ảnh.png", type: "image/png", size: 5 * 1024 * 1024 + 1 },
    { name: "ảnh.jpg", type: "image/jpeg", size: 0 },
    { name: "payload.svg", type: "image/svg+xml", size: 100 },
    { name: "payload.png", type: "image/jpeg", size: 100 },
  ]) assert.notEqual(validateImageFile(file), "");
});

test("calendar selections retain their day and year at UTC+7 instead of shifting the billing month or lower year boundary", () => {
  const moduleURL = new URL("../../shared/inputValidation.mjs", import.meta.url).href;
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { validateInput, normalizeInput, parseInputDate } from ${JSON.stringify(moduleURL)};
    const input = { startDate: new Date(1900, 0, 1), endDate: new Date(2100, 11, 31) };
    console.log(JSON.stringify({
      normalized: normalizeInput("booking", input),
      errors: validateInput("booking", input),
      billingMonth: parseInputDate(new Date(2026, 0, 1)).toISOString().slice(0, 7),
    }));
  `], { env: { ...process.env, TZ: "Etc/GMT-7" }, encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), {
    normalized: { startDate: "1900-01-01", endDate: "2100-12-31" },
    errors: {},
    billingMonth: "2026-01",
  });
});

test("stored tenant calendar dates remain valid during updates west of UTC", () => {
  const middlewareURL = new URL("../middleware/inputValidation.js", import.meta.url).href;
  const validationURL = new URL("../../shared/inputValidation.mjs", import.meta.url).href;
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { storedInput } from ${JSON.stringify(middlewareURL)};
    import { validateInput } from ${JSON.stringify(validationURL)};
    const stored = { ...${JSON.stringify(tenant)}, birthday: new Date("1900-01-01T00:00:00Z"), CIDIssuedDate: new Date("2020-01-01T00:00:00Z") };
    const values = { ...storedInput("tenant", stored), phone2: "" };
    console.log(JSON.stringify({
      birthday: values.birthday,
      issued: values.CIDIssuedDate,
      errors: validateInput("tenant", values, { now: new Date("2026-11-18T12:00:00Z") }),
    }));
  `], { env: { ...process.env, TZ: "America/Los_Angeles" }, encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), {
    birthday: "1900-01-01",
    issued: "2020-01-01",
    errors: {},
  });
});
