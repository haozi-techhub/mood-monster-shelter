const positive = (value, fallback = 0) => /^\d+$/.test(String(value || '')) && Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback
const loadConfig = (env = process.env) => ({
  envId: env.CLOUDBASE_ENV_ID || '',
  secret: env.ACCESS_HMAC_SECRET || '',
  origins: (env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean),
  basePath: (env.API_BASE_PATH || '').replace(/\/$/, ''),
  enabled: env.MODEL_ENABLED === 'true',
  apiKey: env.MODEL_API_KEY || '', apiUrl: env.MODEL_API_URL || '', model: env.MODEL_NAME || '',
  providerNotice: env.MODEL_PRIVACY_NOTICE || '',
  globalDaily: positive(env.GLOBAL_DAILY_ATTEMPT_LIMIT),
  sessionMinute: positive(env.SESSION_MINUTE_ATTEMPT_LIMIT, 6),
  exchangeMinute: positive(env.EXCHANGE_MINUTE_LIMIT, 30),
  sessionMs: 8 * 3600000, attemptMs: 10000, totalMs: 22000,
  consentVersion: 'cloud-v2',
})
const configured = c => c.secret.length >= 32 && Boolean(c.envId)
const modelReady = c => configured(c) && c.enabled && c.globalDaily > 0 && Boolean(c.apiKey && c.model && c.providerNotice) && /^https:\/\//.test(c.apiUrl)
module.exports = { loadConfig, configured, modelReady }
