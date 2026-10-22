import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import { MenuItem } from "./restaurant.model.js";

const MAX_IMAGES = 5;

/* =========================================================
   CLOUDINARY CONFIG (lazy: .env load hone ke baad keys padhi jaati hain)
   Is file ko kisi aur config file ki zaroorat nahi hai.
========================================================= */

let cloudinaryConfigured = false;


const getCloudinary = () => {
  if (!cloudinaryConfigured) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    cloudinaryConfigured = true;
  }

  return cloudinary;
};

/* =========================================================
   1. MULTER: files memory mein lo
========================================================= */

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: MAX_IMAGES },
  fileFilter: (req, file, cb) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only JPG, PNG or WEBP images are allowed."));
    }
  },
}).array("images", MAX_IMAGES);

const badRequest = (res, message) =>
  res.status(400).json({
    success: false,
    statusCode: 400,
    message,
    data: null,
  });

export const handleMenuImageUpload = (req, res, next) => {
  upload(req, res, (err) => {
    if (!err) return next();

    return badRequest(
      res,
      err.code === "LIMIT_FILE_SIZE"
        ? "Each image must be 5MB or smaller."
        : err.message
    );
  });
};

/* =========================================================
   2. FormData mein sab string aata hai, usse sahi type mein badlo
========================================================= */

export const normalizeMenuFormData = (req, res, next) => {
  for (const key of ["isAvailable", "isFeatured", "isActive", "trackStock"]) {
    if (req.body[key] === "true") req.body[key] = true;
    if (req.body[key] === "false") req.body[key] = false;
  }

  for (const key of ["variants", "addons", "allergens"]) {
    if (typeof req.body[key] === "string") {
      try {
        req.body[key] = JSON.parse(req.body[key]);
      } catch {
        return badRequest(res, `${key} must be valid JSON.`);
      }
    }
  }

  next();
};

/* =========================================================
   3. Cloudinary par upload + body.images set karo
========================================================= */

const uploadBuffer = (client, buffer) =>
  new Promise((resolve, reject) => {
    const stream = client.uploader.upload_stream(
      { folder: "hotel/menu", resource_type: "image" },
      (error, result) =>
        error
          ? reject(error)
          : resolve({ url: result.secure_url, publicId: result.public_id })
    );

    stream.end(buffer);
  });

export const uploadImagesToCloudinary = async (req, res, next) => {
  try {
    const files = req.files || [];
    const hasExistingField = req.body.existingImages !== undefined;

    // Image se related kuch nahi bheja
    if (!files.length && !hasExistingField) return next();

    let kept = [];

    if (hasExistingField) {
      try {
        kept = JSON.parse(req.body.existingImages);
      } catch {
        return badRequest(res, "existingImages must be valid JSON.");
      }

      if (
        !Array.isArray(kept) ||
        !kept.every((img) => img && typeof img.url === "string")
      ) {
        return badRequest(res, "existingImages is invalid.");
      }

      kept = kept.map((img) => ({
        url: img.url,
        publicId: img.publicId || "",
      }));
    }

    if (kept.length + files.length > MAX_IMAGES) {
      return badRequest(
        res,
        `You can add up to ${MAX_IMAGES} images per item.`
      );
    }

    const client = getCloudinary();

    const uploaded = await Promise.all(
      files.map((file) => uploadBuffer(client, file.buffer))
    );

    // Update par: jo purani images hata di gayi, save hone ke baad Cloudinary se delete karo
    if (req.params.id && hasExistingField) {
      const existing = await MenuItem.findById(req.params.id).select("images");
      const keptIds = new Set(kept.map((img) => img.publicId).filter(Boolean));

      const removedIds = (existing?.images || [])
        .map((img) => (typeof img === "string" ? "" : img.publicId))
        .filter((publicId) => publicId && !keptIds.has(publicId));

      res.on("finish", () => {
        if (res.statusCode < 400) {
          removedIds.forEach((publicId) =>
            client.uploader.destroy(publicId).catch(() => {})
          );
        }
      });
    }

    req.body.images = [...kept, ...uploaded];
    delete req.body.existingImages;

    next();
  } catch (error) {
    next(error);
  }
};