class ApiError extends Error {
  constructor(code, status = 400, retryAfterSeconds) {
    super(code); this.code = code; this.status = status; this.retryAfterSeconds = retryAfterSeconds
  }
}
module.exports = { ApiError }
