import ApiError from "../utils/ApiError.js";

export const authorize = (...allowedRoles) => (req, res, next) => {
  
  if (!req.user) {
    return next(new ApiError(401, "Not authenticated"));
  }
  console.log("Logged-in role:", req.user?.role);
console.log("Allowed roles:", allowedRoles);

  if (!allowedRoles.includes(req.user.role)) {
    return next(
      new ApiError(403, "You do not have permission to perform this action")
    );
  }

  next();
};