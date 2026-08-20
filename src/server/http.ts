const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', '::1', '[::1]', 'localhost']);
const DEFAULT_MAX_REQUEST_BYTES = 1_000_000;

export class PayloadTooLargeError extends Error {
  readonly status = 413;

  constructor() {
    super('请求体过大');
    this.name = 'PayloadTooLargeError';
  }
}

export class InvalidJsonError extends Error {
  readonly status = 400;

  constructor() {
    super('请求体不是合法 JSON');
    this.name = 'InvalidJsonError';
  }
}

export function isLoopbackRequest(request: Request): boolean {
  return LOOPBACK_HOSTNAMES.has(new URL(request.url).hostname.toLowerCase());
}

export async function readJsonBody(
  request: Request,
  maxBytes = DEFAULT_MAX_REQUEST_BYTES,
): Promise<unknown> {
  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new PayloadTooLargeError();
  }

  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    throw new PayloadTooLargeError();
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new InvalidJsonError();
  }
}

export function errorStatus(error: unknown): number {
  if (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number'
  ) {
    return error.status;
  }
  return 400;
}

export function publicErrorMessage(error: unknown, nodeEnv = process.env.NODE_ENV): string {
  if (nodeEnv !== 'production') {
    return error instanceof Error ? error.message : String(error);
  }
  if (error instanceof PayloadTooLargeError || error instanceof InvalidJsonError) {
    return error.message;
  }
  if (error instanceof Error && error.message.startsWith('请求参数不合法')) {
    return error.message;
  }
  return '请求处理失败，请查看服务端日志';
}

export function reportServerError(scope: string, error: unknown): void {
  console.error(`[${new Date().toISOString()}] ${scope}`, error);
}

export function localOnlyResponse(request: Request): Response | null {
  if (isLoopbackRequest(request)) return null;
  return Response.json({ error: '服务仅允许从当前电脑访问' }, { status: 403 });
}
