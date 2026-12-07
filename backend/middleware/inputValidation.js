import { INPUT_RULES, isValidObjectId, normalizeInput, validateInput } from "../../shared/inputValidation.mjs";

export function rejectInput(res, errors, message = "Please correct the invalid fields.") {
  return res.status(400).json({ message, errors });
}

export function validParameters(req, res) {
  const errors = {};
  for (const [field, value] of Object.entries(req.params ?? {})) {
    if ((field === "id" || field.endsWith("Id")) && !isValidObjectId(value)) errors[field] = "Select a valid record.";
  }
  if (Object.keys(errors).length) {
    rejectInput(res, errors);
    return false;
  }
  return true;
}

// Mongoose references must be plain IDs, not ObjectIds or populated documents.
export function storedInput(kind, record) {
  const source = record?.toObject ? record.toObject() : record;
  const values = normalizeInput(kind, source ?? {});
  for (const [field, rule] of Object.entries(INPUT_RULES[kind])) {
    // Stored calendar dates use UTC; picker Date objects use the browser's local day.
    if (rule.type === "date" && source?.[field] instanceof Date && Number.isFinite(source[field].getTime())) values[field] = source[field].toISOString().slice(0, 10);
    if (rule.type === "id" && values[field] != null) values[field] = String(values[field]._id ?? values[field]);
    if (rule.type === "ids" && Array.isArray(values[field])) values[field] = values[field].map((item) => String(item._id ?? item));
  }
  return values;
}

export function checkedInput(res, kind, input, { stored, ...options } = {}) {
  const rawErrors = validateInput(kind, input, { ...options, partial: Boolean(stored) || options.partial });
  if (Object.keys(rawErrors).length) {
    rejectInput(res, rawErrors);
    return null;
  }
  const normalized = normalizeInput(kind, input);
  const values = stored ? { ...storedInput(kind, stored), ...normalized } : normalized;
  const errors = validateInput(kind, values, options);
  if (Object.keys(errors).length) {
    rejectInput(res, errors);
    return null;
  }
  return stored ? normalized : values;
}

export function monthDate(value) {
  if (value === undefined || value === null || value === "") return value;
  if (typeof value !== "string") return value;
  const month = value.trim();
  return month === "" ? "" : (/^\d{4}-\d{2}$/.test(month) ? `${month}-01` : NaN);
}
