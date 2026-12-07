import { writeMeter, meterPeriod } from "../middleware/meterValidation.js";
import ElectricMeter from "../models/ElectricMeter.model.js";
import Contract from "../models/Contract.model.js";

export const getRoomElectric = async (req, res) => {
  try {
    const now = new Date();
    const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const contracts = await Contract.find({
      startDate: { $lte: endOfMonth },
      endDate: { $gte: today },
      status: "active",
    })
      .populate("roomId", "roomNumber landlordID")
      .populate("tenantId", "fullname");

    const result = await Promise.all(
      contracts
        .filter(
          (contract) =>
            contract.roomId &&
            contract.roomId.landlordID?.toString() === req.user.id
        )
        .map(async (contract) => {
          const previousRecord = await ElectricMeter.findOne({
            contract_id: contract._id,
            recordDate: { $lt: startOfCurrentMonth },
          }).sort({ recordDate: -1 });

          const currentRecord = await ElectricMeter.findOne({
            contract_id: contract._id,
            recordDate: {
              $gte: startOfCurrentMonth,
              $lte: endOfMonth,
            },
          });

          return {
            contract_id: contract._id.toString(),
            room: contract.roomId,
            tenant: contract.tenantId,
            lastElectricIndex: previousRecord?.currentIndex || 0,
            currentIndex: currentRecord?.currentIndex ?? null,
            consumed: currentRecord?.consumed ?? null,
          };
        })
    );

    res.status(200).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Tạo hoặc cập nhật chỉ số điện
export const createElectricMeter = (req, res) => writeMeter(req, res, ElectricMeter, "electric");

// Lấy lịch sử chỉ số điện theo tháng
export const getElectricMeterHistory = async (req, res) => {
  try {
    const period = meterPeriod(res, req.query);
    if (!period) return;
    const { start, end } = period;

    const records = await ElectricMeter.find({
      recordDate: { $gte: start, $lt: end },
    }).populate({
      path: "contract_id",
      populate: [
        { path: "roomId", select: "roomNumber" },
        { path: "tenantId", select: "fullname" },
      ],
    });

    res.status(200).json(records);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
