// Retired paid entrypoint. All model traffic uses shelterApi with access and quotas.
exports.main = async () => ({ ok: false, error: { code: 'ACCESS_DENIED' } })
