import crypto from "node:crypto";

const getSecret = () => {
  const secret = process.env.QR_TOKEN_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "QR_TOKEN_SECRET must contain at least 32 characters."
    );
  }

  return secret;
};

const sign = (payload) =>
  crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");

export const createOrderQrToken = (
  orderId,
  expiresInSeconds = 24 * 60 * 60
) => {
  const payload = Buffer.from(
    JSON.stringify({
      orderId: String(orderId),
      purpose: "restaurant_order_tracking",
      exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
    })
  ).toString("base64url");

  return `${payload}.${sign(payload)}`;
};

export const verifyOrderQrToken = (token) => {
  if (typeof token !== "string" || token.length > 2048) {
    throw new Error("Invalid tracking token.");
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    throw new Error("Invalid tracking token.");
  }

  const [payload, signature] = parts;
  const expected = sign(payload);

  const receivedBuffer = Buffer.from(signature, "base64url");
  const expectedBuffer = Buffer.from(expected, "base64url");

  if (
    receivedBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(receivedBuffer, expectedBuffer)
  ) {
    throw new Error("Invalid tracking token.");
  }

  let data;

  try {
    data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );
  } catch {
    throw new Error("Invalid tracking token.");
  }

  if (
    data.purpose !== "restaurant_order_tracking" ||
    !/^[a-f\d]{24}$/i.test(data.orderId || "") ||
    !Number.isInteger(data.exp) ||
    data.exp <= Math.floor(Date.now() / 1000)
  ) {
    throw new Error("Tracking link is invalid or expired.");
  }

  return {
    orderId: data.orderId,
    expiresAt: new Date(data.exp * 1000),
  };
};