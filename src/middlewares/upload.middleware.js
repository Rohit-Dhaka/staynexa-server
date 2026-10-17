import multer from "multer";
import ApiError from "../utils/ApiError.js";

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const MAX_FILES = 6;

const imageFilter = (req, file, cb) => {
  if (file.mimetype.startsWith("image/")) return cb(null, true);
  return cb(new ApiError(400, "Only image files are allowed"));
};

const MULTER_MESSAGES = {
  LIMIT_FILE_SIZE: "Each image must be 5 MB or smaller",
  LIMIT_FILE_COUNT: `You can upload up to ${MAX_FILES} images`,
  LIMIT_UNEXPECTED_FILE: `Unexpected file field. Use "images" and upload up to ${MAX_FILES} files`,
};


const withMulterErrors = (handler) => (req, res, next) => {
  handler(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      return next(
        new ApiError(400, MULTER_MESSAGES[error.code] || error.message)
      );
    }

    return next(error);
  });
};

// Up to 6 images, field name: "images"
export const uploadRoomTypeImages = withMulterErrors(
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES },
    fileFilter: imageFilter,
  }).array("images", MAX_FILES)
);

// The frontend sends the text fields as one JSON string in "data"
export const parseJsonData = (req, res, next) => {
  if (req.body?.data) {
    try {
      req.body = JSON.parse(req.body.data);
    } catch {
      return next(new ApiError(400, "Invalid form data"));
    }
  }
  next();
};