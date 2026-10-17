export const handle = (fn, successStatus = 200) => async (req, res) => {
  try {
    const result = await fn(req);
    res.status(successStatus).json({
      success: true,
      data: result.data,
      message: result.message || "",
    });
  } catch (err) {
    let status = err.statusCode || 500;
    let message = err.message || "Server error";

    if (err.code === 11000) {
      status = 409;
      message = "This entry already exists";
    } else if (err.name === "ValidationError") {
      status = 400;
      message = Object.values(err.errors)
        .map((e) => e.message)
        .join(", ");
    } else if (err.name === "CastError") {
      status = 400;
      message = "Invalid id";
    }

    if (status === 500) console.error(err);
    res.status(status).json({ success: false, message });
  }
};



// export const handle = (fn, successStatus = 200) => async (req, res) => {
//   try {
//     const result = await fn(req);
//     res.status(successStatus).json({
//       success: true,
//       data: result.data,
//       message: result.message || "",
//     });
//   } catch (err) {
//     let status = err.statusCode || 500;
//     let message = err.message || "Server error";

//     if (err.code === 11000) {
//       status = 409;
//       message = "Ye entry pehle se exist karti hai";
//     } else if (err.name === "ValidationError") {
//       status = 400;
//       message = Object.values(err.errors)
//         .map((e) => e.message)
//         .join(", ");
//     } else if (err.name === "CastError") {
//       status = 400;
//       message = "Invalid id";
//     }

//     if (status === 500) console.error(err);
//     res.status(status).json({ success: false, message });
//   }
// };


// export const handle = (fn, successStatus = 200) => async (req, res) => {
//   try {
//     const result = await fn(req);
//     res.status(successStatus).json({
//       success: true,
//       data: result.data,
//       message: result.message || "",
//     });
//   } catch (err) {
//     let status = err.statusCode || 500;
//     let message = err.message || "Server error";

//     if (err.code === 11000) {
//       status = 409;
//       message = "This entry already exists";
//     } else if (err.name === "ValidationError") {
//       status = 400;
//       message = Object.values(err.errors)
//         .map((e) => e.message)
//         .join(", ");
//     } else if (err.name === "CastError") {
//       status = 400;
//       message = "Invalid id";
//     }

//     if (status === 500) console.error(err);
//     res.status(status).json({ success: false, message });
//   }
// };