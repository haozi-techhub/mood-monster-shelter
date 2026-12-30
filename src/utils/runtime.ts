export const isWebPreview = process.env.TARO_ENV === 'h5'
const configuredUrl = (process.env.TARO_APP_API_BASE_URL || '').replace(/\/$/, '')
// Only the public gateway URL belongs in the browser bundle.
export const cloudApiBaseUrl = /^(https:\/\/[^?#]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?[^?#]*)$/.test(configuredUrl) ? configuredUrl : ''
export const isCloudEnabled = Boolean(cloudApiBaseUrl)
