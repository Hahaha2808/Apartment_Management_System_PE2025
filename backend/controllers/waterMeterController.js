import { writeMeter, meterPeriod } from "../middleware/meterValidation.js";
import WaterMeter from "../models/WaterMeter.model.js";
import Contract from "../models/Contract.model.js";

//get all rooms with active contracts for the current month
export const getRoomWater = async (req, res) => {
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
          const previousRecord = await WaterMeter.findOne({
            contract_id: contract._id,
            recordDate: { $lt: startOfCurrentMonth },
          }).sort({ recordDate: -1 });

          const currentRecord = await WaterMeter.findOne({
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
            lastWaterIndex: previousRecord?.currentIndex || 0,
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

//save new water meter record
export const createWaterMeter = (req, res) => writeMeter(req, res, WaterMeter, "water");
//get water meter history for a specific month
export const getWaterMeterHistory = async (req, res) => {
  try {
    const period = meterPeriod(res, req.query);
    if (!period) return;
    const { start, end } = period;

    const records = await WaterMeter.find({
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
