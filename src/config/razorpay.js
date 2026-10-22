import Razorpay from "razorpay";

let razorpayInstance = null;

const getEnv = (name) => {
  const value = process.env[name];

  if (!value || !String(value).trim()) {
    const error = new Error(`${name} is not configured.`);
    error.statusCode = 500;
    throw error;
  }

  return String(value).trim();
};

export const getRazorpayKeyId = () => getEnv("RAZORPAY_KEY_ID");

export const getRazorpayKeySecret = () => getEnv("RAZORPAY_KEY_SECRET");

export const getRazorpayWebhookSecret = () =>
  getEnv("RAZORPAY_WEBHOOK_SECRET");


export const getRazorpay = () => {
  if (!razorpayInstance) {
    razorpayInstance = new Razorpay({
      key_id: getRazorpayKeyId(),
      key_secret: getRazorpayKeySecret(),
    });
  }

  return razorpayInstance;
};