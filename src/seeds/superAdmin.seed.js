import mongoose from "mongoose";
import { env } from "../config/env.js";
import { connectDB } from "../config/db.js";
import User from "../modules/users/users.model.js";
import { ROLES } from "../constants/roles.js";
import { hashPassword } from "../utils/hashPassword.js";

const seedSuperAdmin = async () => {
  const { name, email, password } = env.superAdmin;

  if (!email || !password) {
    console.error("SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD are required in .env");
    process.exit(1);
  }

  await connectDB();

  const existing = await User.findOne({ role: ROLES.SUPER_ADMIN });

  if (existing) {
    console.log(`Super admin already exists: ${existing.email}`);
  } else {
    await User.create({
      name: name || "Super Admin",
      email: email.toLowerCase(),
      password: await hashPassword(password),
      role: ROLES.SUPER_ADMIN,
    });
    console.log(`Super admin created: ${email}`);
  }

  await mongoose.connection.close();
  process.exit(0);
};

seedSuperAdmin();