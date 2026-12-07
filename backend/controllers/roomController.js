import { checkedInput, validParameters, rejectInput } from "../middleware/inputValidation.js";
import Room from "../models/Room.model.js";
import Contract from "../models/Contract.model.js";

// Add new room
export const addRoom = async (req, res) => {
  try {
    const input = checkedInput(res, "room", req.body);
    if (!input) return;
    const {
      roomNumber,
      price,
      length,
      width,
      maxPeople,
      area,
      numberBedroom,
      address,
      allowMale,
      allowFemale,
      description,
      status,
    } = input;

    const image = req.file ? req.file.filename : null;


    const newRoom = new Room({
      roomNumber,
      price,
      length,
      width,
      maxPeople,
      area,
      numberBedroom,
      address,
      allowMale,
      allowFemale,
      description,
      image,
      status,
      landlordID: req.user.id,
    });

    await newRoom.save();

    res.status(201).json({
      success: true,
      message: "Room added successfully.",
      room: newRoom,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        error: "Room with this number and address already exists.",
      });
    }
    console.error("Error while adding room", error);
    res.status(500).json({
      success: false,
      error: "Server error while adding room.",
    });
  }
};

// Get all rooms
export const getAllRooms = async (req, res) => {
  try {
    const filters = checkedInput(res, "roomFilters", req.query);
    if (!filters) return;
    const { roomStatus, feeStatus, roomSearch, area, numberBedroom, address } =
      filters;
    const literalSearch = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const query = {
      landlordID: req.user.id,
      status: { $ne: "disabled" },
    };

    if (roomStatus) query.status = roomStatus;
    if (feeStatus) query.feeStatus = feeStatus;
    if (roomSearch) query.roomNumber = { $regex: literalSearch(roomSearch), $options: "i" };
    if (area) query.area = Number(area);
    if (numberBedroom) query.numberBedroom = Number(numberBedroom);
    if (address) query.address = { $regex: literalSearch(address), $options: "i" };

    const rooms = await Room.find(query).lean();

    const roomIds = rooms.map((r) => r._id);

    const activeContracts = await Contract.find({
      roomId: { $in: roomIds },
      status: "active",
    })
      .populate("tenantId", "fullname")
      .lean();

    const contractMap = {};
    activeContracts.forEach((c) => {
      contractMap[c.roomId.toString()] = {
        tenantName: c.tenantId?.fullname || null,
        contractId: c._id,
      };
    });

    const roomsWithTenant = rooms.map((room) => {
      const match = contractMap[room._id.toString()];
      return {
        ...room,
        currentTenant: match?.tenantName || null,
        currentContractId: match?.contractId || null,
        status:
          room.status === "disabled"
            ? "disabled"
            : match
            ? "rented"
            : "available",
      };
    });

    res.status(200).json(roomsWithTenant);
  } catch (err) {
    console.error("❌ getAllRooms failed:", err);
    res.status(500).json({
      message: "Error fetching room list",
      error: err.message,
    });
  }
};

// Get room by ID
export const getRoomById = async (req, res) => {
  try {
    if (!validParameters(req, res)) return;
    const room = await Room.findById(req.params.id);

    if (!room) return res.status(404).json({ message: "Room not found." });

    // Check if the user is the landlord of the room
    if (room.landlordID.toString() !== req.user.id) {
      return res
        .status(403)
        .json({ message: "Unauthorized access to this room." });
    }

    res.json(room);
  } catch (err) {
    res.status(500).json({
      message: "Error retrieving room.",
      error: err.message,
    });
  }
};

// Update room
export const updateRoom = async (req, res) => {
  try {
    if (!validParameters(req, res)) return;
    const room = await Room.findById(req.params.id);

    if (!room) return res.status(404).json({ message: "Room not found." });

    // Check if the user is the landlord of the room
    if (room.landlordID.toString() !== req.user.id) {
      return res
        .status(403)
        .json({ message: "Unauthorized to update this room." });
    }

    const updatedData = checkedInput(res, "room", req.body, { stored: room });
    if (!updatedData) return;
    if (req.file) {
      updatedData.image = req.file.filename;
    }

    const updatedRoom = await Room.findByIdAndUpdate(
      req.params.id,
      updatedData,
      { new: true }
    );

    res.json({
      message: "Room updated successfully.",
      room: updatedRoom,
    });
  } catch (err) {
    res.status(500).json({
      message: "Error updating room.",
      error: err.message,
    });
  }
};
// PATCH /api/rooms/:id/status
export const updateRoomStatus = async (req, res) => {
  try {
    if (!validParameters(req, res)) return;
    const room = await Room.findById(req.params.id);
    if (!room) {
      return res.status(404).json({ message: "Room not found." });
    }

    // Check authorization
    if (room.landlordID.toString() !== req.user.id) {
      return res.status(403).json({ message: "Unauthorized." });
    }

    if (!req.body?.status) return rejectInput(res, { status: "Select a supported value." });
    const input = checkedInput(res, "room", { status: req.body.status }, { stored: room });
    if (!input) return;
    const { status } = input;

    // switch to disabled → check if there are any active contracts
    if (status === "disabled") {
      const activeContract = await Contract.findOne({
        roomId: room._id,
        status: "active",
      });

      if (activeContract) {
        return res.status(400).json({
          message: "Cannot disable room with an active contract.",
        });
      }
    }

    // Restore: switch from disable → available
    if (room.status === "disabled" && status !== "disabled") {
      room.status = status;
      await room.save();
      return res.json({
        message: `Room restored to status "${status}"`,
        room,
      });
    }

    // switch from available → disabled
    room.status = status;
    await room.save();

    res.json({
      message: `Room status updated to "${status}"`,
      room,
    });
  } catch (err) {
    console.error("❌ Error updating room status:", err);
    res.status(500).json({
      message: "Server error while updating room status.",
      error: err.message,
    });
  }
};

//getRoomStatusSummary for chart
export const getRoomStatusSummary = async (req, res) => {
  try {
    console.log("==[START]== Get Room Status Summary");
    if (!req.user) {
      console.log("⚠️ req.user is undefined");
      return res.status(401).json({ message: "Unauthorized" });
    }
    const landlordId = req.user.id;
    console.log("✅ Logged-in landlordId:", landlordId);

    const allRooms = await Room.find({ landlordID: landlordId });
    console.log("📦 Rooms found:", allRooms.length);

    const occupied = allRooms.filter((r) => r.status === "rented").length;
    const available = allRooms.filter((r) => r.status === "available").length;

    console.log("📊 Occupied:", occupied, "| Available:", available);
    res.json({ occupied, available });
  } catch (err) {
    console.error("❌ Error fetching room status summary:", err);
    res.status(500).json({ message: "Internal server error" });
  }
};

export const getAvailableRoomsInRange = async (req, res) => {
  try {
    const range = checkedInput(res, "booking", req.query);
    if (!range) return;
    const { startDate, endDate } = range;
    const landlordID = req.user.id;


    const start = new Date(startDate);
    const end = new Date(endDate);

    // Step 1: Lấy toàn bộ phòng của landlord (loại bỏ phòng disabled)
    const rooms = await Room.find({
      landlordID,
      status: { $ne: "disabled" },
    }).select("roomNumber address area numberBedroom description price");

    const roomIds = rooms.map((r) => r._id);

    // Step 2: Tìm hợp đồng active có ngày chồng lấn
    const conflictingContracts = await Contract.find({
      roomId: { $in: roomIds },
      status: "active",
      startDate: { $lte: end },
      endDate: { $gte: start },
    });

    const conflictingRoomIds = conflictingContracts.map((c) =>
      c.roomId.toString()
    );

    // Step 3: Lọc bỏ phòng bị chồng lấn
    const availableRooms = rooms.filter(
      (room) => !conflictingRoomIds.includes(room._id.toString())
    );

    res.json(availableRooms);
  } catch (err) {
    console.error("❌ Error fetching available rooms:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};
