import type { NextConfig } from 'next';

const config: NextConfig = {
  // src/ 里的相对 import 都带 .js 后缀（NodeNext 风格），
  // 打包时要能落回 .ts 源文件。
  turbopack: {
    resolveExtensions: ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.json'],
  },
};

export default config;
