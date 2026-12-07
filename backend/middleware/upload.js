import multer from "multer";
import path from "path";
import { open, unlink } from "node:fs/promises";
import { LIMITS, validateImageFile } from "../../shared/inputValidation.mjs";

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, file.fieldname + "-" + uniqueSuffix + path.extname(file.originalname));
  },
});
const upload = multer({
  storage,
  limits: { fileSize: LIMITS.imageBytes, files: 1 },
  fileFilter: (req, file, cb) => {
    const message = validateImageFile({ ...file, size: 1 });
    cb(message ? new Error(message) : null, !message);
  },
});

async function removeNewUpload(file) {
  if (file?.path) await unlink(file.path).catch(() => {});
}

async function verifySignature(file) {
  const message = validateImageFile(file);
  if (message) return message;
  const handle = await open(file.path, "r");
  try {
    const bytes = Buffer.alloc(12);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    const jpeg = bytesRead === 12 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const png = bytesRead === 12 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const webp = bytesRead === 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    if ((file.mimetype === "image/jpeg" && jpeg) || (file.mimetype === "image/png" && png) || (file.mimetype === "image/webp" && webp)) return "";
    return "Image contents must match its JPEG, PNG or WebP type.";
  } finally {
    await handle.close();
  }
}

export default {
  single(field) {
    return (req, res, next) => {
      upload.single(field)(req, res, async (error) => {
        let message = error ? (error.code === "LIMIT_FILE_SIZE" ? "Image must be at most 5 MiB." : "Choose one valid JPEG, PNG or WebP image.") : "";
        if (!message && req.file) {
          try { message = await verifySignature(req.file); }
          catch { message = "Unable to read uploaded image."; }
        }
        if (message) {
          await removeNewUpload(req.file);
          return res.status(400).json({ message, errors: { image: message } });
        }
        // Only this request's newly stored file is removed on a rejected write.
        const json = res.json.bind(res);
        res.json = (body) => {
          if (res.statusCode >= 400 && req.file) {
            removeNewUpload(req.file).then(() => json(body));
            return res;
          }
          return json(body);
        };
        next();
      });
    };
  },
};
