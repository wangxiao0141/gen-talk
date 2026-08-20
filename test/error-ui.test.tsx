// @vitest-environment jsdom

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ErrorPage from '@/app/error';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('application error UI', () => {
  it('announces the failure and exposes a working retry action', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const retry = vi.fn<() => void>();

    render(<ErrorPage error={new Error('render failed')} retry={retry} />);

    expect(screen.getByRole('alert')).toHaveTextContent('页面暂时无法显示');
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
