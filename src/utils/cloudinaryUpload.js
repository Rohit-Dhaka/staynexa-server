import cloudinary from "../config/cloudinary.js";
import ApiError from "./ApiError.js";

const ensureConfigured = () => {
  const { cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret } =
    cloudinary.config();

  if (!cloudName || !apiKey || !apiSecret) {
    throw new ApiError(
      500,
      "Cloudinary is not configured. Check the CLOUDINARY_* values in .env"
    );
  }
};

const uploadOne = (file, folder) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: "image" },
      (error, result) => {
        if (error) return reject(error);
        return resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(file.buffer);
  });

export const uploadImages = async (files = [], folder) => {
  if (!files || files.length === 0) return [];

  ensureConfigured();

  try {
    return await Promise.all(files.map((file) => uploadOne(file, folder)));
  } catch (error) {
    throw new ApiError(
      502,
      `Image upload failed: ${error.message || "Cloudinary error"}`
    );
  }
};

export const deleteImages = async (publicIds = []) => {
  if (!publicIds || publicIds.length === 0) return;

  await Promise.all(
    publicIds.map((publicId) =>
      cloudinary.uploader.destroy(publicId).catch(() => null)
    )
  );
};