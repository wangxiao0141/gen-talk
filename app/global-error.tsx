'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="zh-CN">
      <body
        style={{
          alignItems: 'center',
          background: '#0a0a0a',
          color: '#fafafa',
          display: 'flex',
          fontFamily: 'system-ui, sans-serif',
          justifyContent: 'center',
          margin: 0,
          minHeight: '100vh',
          padding: 24,
        }}
      >
        <main style={{ maxWidth: 480, textAlign: 'center' }} role="alert">
          <h1>应用发生了未预期错误</h1>
          <p style={{ color: '#a3a3a3' }}>请重试；如果问题持续，请查看启动终端中的错误记录。</p>
          <button
            onClick={retry}
            style={{
              background: '#fafafa',
              border: 0,
              borderRadius: 6,
              color: '#0a0a0a',
              cursor: 'pointer',
              padding: '10px 18px',
            }}
            type="button"
          >
            重试
          </button>
        </main>
      </body>
    </html>
  );
}
