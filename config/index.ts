import { defineConfig, type UserConfigExport } from '@tarojs/cli'

import devConfig from './dev'
import prodConfig from './prod'

export default defineConfig<'webpack5'>(async (merge, { command, mode }) => {
  const isH5 = process.env.TARO_ENV === 'h5'
  const isH5Preview = isH5 && process.env.NODE_ENV === 'development'
  const baseConfig: UserConfigExport<'webpack5'> = {
    projectName: 'mood-monster-shelter',
    date: '2026-07-15',
    designWidth: 750,
    deviceRatio: {
      640: 2.34 / 2,
      750: 1,
      828: 1.81 / 2,
    },
    sourceRoot: 'src',
    outputRoot: isH5Preview ? 'dist/h5-dev' : `dist/${process.env.TARO_ENV || 'weapp'}`,
    plugins: [],
    defineConstants: {
      'process.env.TARO_APP_API_BASE_URL': JSON.stringify(process.env.TARO_APP_API_BASE_URL || ''),
      'process.env.TARO_APP_USE_CLOUD': JSON.stringify(process.env.TARO_APP_USE_CLOUD || 'false'),
      'process.env.TARO_APP_CLOUDBASE_ENV': JSON.stringify(process.env.TARO_APP_CLOUDBASE_ENV || ''),
    },
    copy: {
      patterns: [],
      options: {},
    },
    framework: 'react',
    compiler: {
      type: 'webpack5',
      prebundle: { enable: false },
    },
    // Taro's persistent H5 cache can reuse stale page configs across restarts.
    cache: { enable: !isH5 },
    mini: {
      postcss: {
        pxtransform: { enable: true, config: {} },
        url: { enable: true, config: { limit: 1024 } },
        cssModules: { enable: false, config: { namingPattern: 'module', generateScopedName: '[name]__[local]___[hash:base64:5]' } },
      },
    },
    h5: {
      publicPath: '/',
      staticDirectory: 'static',
      postcss: {
        autoprefixer: { enable: true, config: {} },
        cssModules: { enable: false, config: { namingPattern: 'module', generateScopedName: '[name]__[local]___[hash:base64:5]' } },
      },
    },
  }

  if (process.env.NODE_ENV === 'development') return merge({}, baseConfig, devConfig)
  return merge({}, baseConfig, prodConfig)
})
