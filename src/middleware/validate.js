// Runs BEFORE a controller ever sees the request. Frontend validation is
// for a good user experience; this is the authoritative check — the client
// can always be bypassed (curl, Postman, a compromised frontend build), so
// nothing here can be assumed to already be correct.
export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);

  if (!result.success) {
    const errors = result.error.issues.map((issue) => ({
      field: issue.path.join(".") || "(root)",
      message: issue.message,
    }));
    return res.status(400).json({
      message: "Please check the highlighted fields and try again.",
      errors,
    });
  }

  // Replace req.body with the parsed/coerced data (e.g. trimmed strings)
  // so controllers can trust it downstream.
  req.body = result.data;
  next();
};
