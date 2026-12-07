import Contract from "../models/Contract.model.js";
import { isValidObjectId } from "../../shared/inputValidation.mjs";
import { checkedInput, rejectInput } from "./inputValidation.js";

export async function writeMeter(req, res, Model, label) {
  try {
    const raw = req.body;
    if (!raw || !isValidObjectId(raw.contract_id)) return rejectInput(res, { contract_id: "Select a valid contract." });
    const input = checkedInput(res, "meter", { ...raw, previousIndex: Object.hasOwn(raw, "previousIndex") ? raw.previousIndex : 0 });
    if (!input) return;
    const contract = await Contract.findById(input.contract_id).populate("roomId");
    if (!contract?.roomId || String(contract.roomId.landlordID) !== req.user.id) return res.status(403).json({ message: "Unauthorized." });
    const date = input.recordDate ? new Date(input.recordDate) : new Date();
    const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
    const nextMonth = new Date(date.getFullYear(), date.getMonth() + 1, 1);
    const existing = await Model.findOne({ contract_id: input.contract_id, recordDate: { $gte: monthStart, $lt: nextMonth } });
    const last = existing ? null : await Model.findOne({ contract_id: input.contract_id, recordDate: { $lt: monthStart } }).sort({ recordDate: -1 });
    const previousIndex = existing ? existing.previousIndex : (last?.currentIndex ?? 0);
    const values = checkedInput(res, "meter", { ...input, previousIndex, recordDate: date });
    if (!values) return;
    const record = existing ?? new Model({ contract_id: values.contract_id });
    record.previousIndex = values.previousIndex;
    record.currentIndex = values.currentIndex;
    record.consumed = values.currentIndex - values.previousIndex;
    record.recordDate = date;
    await record.save();
    return res.status(existing ? 200 : 201).json({
      success: true,
      ...(existing ? { updated: true } : { created: true }),
      message: existing ? `Updated existing ${label} record.` : `Created new ${label} record.`,
      record,
    });
  } catch (error) {
    return res.status(400).json({ message: "Unable to save meter reading.", errors: { _form: error.message } });
  }
}

export function meterPeriod(res, query) {
  const input = checkedInput(res, "period", query);
  if (!input) return null;
  const now = new Date();
  const month = input.month ?? now.getMonth() + 1;
  const year = input.year ?? now.getFullYear();
  return { start: new Date(year, month - 1, 1), end: new Date(year, month, 1) };
}
