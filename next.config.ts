import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // src/ 里的相对 import 都带 .js 后缀（NodeNext 风格），
  // 打包时要能落回 .ts 源文件。
  turbopack: {
    resolveExtensions: ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.json'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), geolocation=(), microphone=()',
          },
        ],
      },
    ];
  },
};

export default config;
