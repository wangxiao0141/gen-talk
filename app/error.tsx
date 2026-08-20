'use client';

import { useEffect } from 'react';

import { Button } from '@/components/ui/button';

export default function ErrorPage({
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
    <main className="bg-background text-foreground flex min-h-screen items-center justify-center p-6">
      <section className="flex max-w-md flex-col gap-4 text-center" role="alert">
        <div>
          <h1 className="text-xl font-semibold">页面暂时无法显示</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            对话状态仍保留在当前页面会话中，可以先尝试重新渲染。
          </p>
        </div>
        <Button onClick={retry}>重试</Button>
      </section>
    </main>
  );
}
