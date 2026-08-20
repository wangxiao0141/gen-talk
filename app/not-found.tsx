import Link from 'next/link';

import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="bg-background text-foreground flex min-h-screen items-center justify-center p-6">
      <section className="flex max-w-md flex-col gap-4 text-center">
        <div>
          <h1 className="text-xl font-semibold">没有这个页面</h1>
          <p className="text-muted-foreground mt-2 text-sm">地址可能写错了，返回对话工作台即可。</p>
        </div>
        <Button asChild>
          <Link href="/">返回工作台</Link>
        </Button>
      </section>
    </main>
  );
}
