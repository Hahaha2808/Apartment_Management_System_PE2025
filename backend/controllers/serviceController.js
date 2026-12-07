import { checkedInput, validParameters, rejectInput } from "../middleware/inputValidation.js";

function serviceInput(res, body, stored) {
  const input = checkedInput(res, "service", body, { stored });
  if (!input) return null;
  const errors = {};
  if (Object.hasOwn(input, "note")) {
    if (Object.hasOwn(input, "description") && input.note !== input.description) errors.note = "Note and description must match.";
    input.description = input.note;
    delete input.note;
  }
  if (Object.hasOwn(input, "active")) {
    const status = input.active ? "active" : "inactive";
    if (Object.hasOwn(input, "status") && input.status !== status) errors.active = "Active and status must match.";
    else input.status = status;
    delete input.active;
  }
  if (Object.keys(errors).length) {
    rejectInput(res, errors);
    return null;
  }
  return input;
}
import Service from "../models/Service.model.js";

export const createService = async (req, res) => {
  try {
    const input = serviceInput(res, req.body);
    if (!input) return;
    const landlordID = req.user?.id;

    const newService = new Service({ ...input, landlordID });

    const saved = await newService.save();

    return res.status(201).json({
      success: true,
      message: "Service created successfully.",
      data: saved,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Internal server error.",
    });
  }
};

// ✅ Lấy toàn bộ dịch vụ theo landlord
export const getAllServices = async (req, res) => {
  try {
    const landlordID = req.user?.id;
    const services = await Service.find({
      landlordID,
      status: { $ne: "deleted" },
    });

    return res.json({
      success: true,
      message: "Fetched services successfully.",
      data: services,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Internal server error.",
    });
  }
};

// ✅ Lấy 1 dịch vụ theo ID
export const getServiceById = async (req, res) => {
  try {
    if (!validParameters(req, res)) return;
    const { id } = req.params;
    const landlordID = req.user?.id;

    const service = await Service.findOne({ _id: id, landlordID });

    if (!service) {
      return res.status(404).json({
        success: false,
        message: "Service not found.",
      });
    }

    return res.json({
      success: true,
      data: service,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Internal server error.",
    });
  }
};

// ✅ Cập nhật dịch vụ
export const updateService = async (req, res) => {
  try {
    if (!validParameters(req, res)) return;
    const { id } = req.params;
    const landlordID = req.user?.id;
    const service = await Service.findOne({ _id: id, landlordID });
    if (!service) return res.status(404).json({ success: false, message: "Service not found or unauthorized." });
    const updateData = serviceInput(res, req.body, service);
    if (!updateData) return;

    const updated = await Service.findOneAndUpdate(
      { _id: id, landlordID },
      updateData,
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Service not found or unauthorized.",
      });
    }

    return res.json({
      success: true,
      message: "Service updated successfully.",
      data: updated,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Internal server error.",
    });
  }
};

// ✅ Xóa dịch vụ
export const deleteService = async (req, res) => {
  try {
    if (!validParameters(req, res)) return;
    const { id } = req.params;
    const landlordID = req.user?.id;

    const deleted = await Service.findOneAndDelete({ _id: id, landlordID });

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Service not found or unauthorized.",
      });
    }

    return res.json({
      success: true,
      message: "Service deleted successfully.",
      data: deleted,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Internal server error.",
    });
  }
};
