/**
 * 从模型返回的文本里抠出第一个完整的 JSON 对象。
 *
 * 为什么不能只用 AI SDK 自带的 extractJsonMiddleware()：它的默认 transform 只剥
 * 开头和结尾的 markdown 围栏（/^```(?:json)?/ 和 /```$/）。实测这个端点上的失败
 * 有三种，只有第一种是它能处理的：
 *   1. ```json 围栏包裹（有时不闭合）  ← 自带 transform 能处理
 *   2. 散文前缀 + JSON，例如"我来追踪一下当前场景：…{…}"  ← 处理不了，^ 锚点匹配不上
 *   3. JSON 被截断（finish=stop 但字符串没收尾）  ← 谁都救不了，只能重试
 *
 * 这里用括号配对扫描，能处理 1 和 2；遇到 3 返回 null，交给上层重试。
 */

/** 扫描出第一个括号配对完整的 JSON 对象；找不到返回 null。 */
export function extractJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i]!;

    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      // 反斜杠只在字符串内部才是转义符
      if (inString) escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }

  // 括号没配平：被截断了
  return null;
}

/**
 * 把字符串内部的裸控制字符转义掉。模型经常在 JSON 字符串里直接打真换行，
 * 这在 JSON 里是非法的，但意图明确，可以安全修复。
 */
export function escapeControlCharsInStrings(json: string): string {
  let out = '';
  let inString = false;
  let escaped = false;

  for (const ch of json) {
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      out += ch;
      if (inString) escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      out += ch;
      continue;
    }

    if (inString) {
      if (ch === '\n') out += '\\n';
      else if (ch === '\r') out += '\\r';
      else if (ch === '\t') out += '\\t';
      else out += ch;
      continue;
    }

    out += ch;
  }

  return out;
}

/**
 * 尽最大努力把文本变成可解析的 JSON。返回处理后的字符串；
 * 实在救不回来就原样返回，让上层的解析错误照常抛出。
 */
export function coerceToJson(text: string): string {
  const trimmed = text.trim();

  // 已经是干净 JSON 就别动
  if (parses(trimmed)) return trimmed;

  const extracted = extractJsonObject(trimmed);
  if (extracted === null) return trimmed;
  if (parses(extracted)) return extracted;

  const repaired = escapeControlCharsInStrings(extracted);
  return parses(repaired) ? repaired : trimmed;
}

function parses(s: string): boolean {
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}

/**
 * coerceToJson 的流式版本：逐块喂进来，逐块吐出可以直接拼成 JSON 的文本。
 *
 * 为什么不能复用 AI SDK 的 extractJsonMiddleware：它一旦收到自定义 transform
 * 就切到 `buffering` 模式，整段攒到 text-end 才吐（见该包
 * middleware/extract-json-middleware.ts 里 `hasCustomTransform ? 'buffering' : 'prefix'`），
 * 流式就没了。而它内置的非 buffering 路径又只认开头的 markdown 围栏，处理不了
 * 散文前缀。
 *
 * 这里做三件事，全部增量完成：
 *   1. 丢掉第一个 `{` 之前的所有东西（围栏、散文前缀一并解决）
 *   2. 跨块维护字符串状态，把字符串内的裸控制字符转义掉
 *   3. 靠括号配平精确认出顶层对象的收尾 `}`，之后的内容（收尾围栏、多余散文）全丢
 *
 * 第 3 点比 SDK 那个"留 12 字符尾巴"的做法干净：不需要猜尾巴多长。
 */
export class IncrementalJsonExtractor {
  private started = false;
  private finished = false;
  private inString = false;
  private escaped = false;
  private depth = 0;

  /** 喂一块原始文本，返回这一块对应的、可直接拼接的输出。 */
  push(delta: string): string {
    if (this.finished) return '';

    let out = '';

    for (const ch of delta) {
      if (!this.started) {
        // 还没进 JSON：丢掉 ```json、散文前缀等一切东西
        if (ch !== '{') continue;
        this.started = true;
        this.depth = 1;
        out += ch;
        continue;
      }

      if (this.escaped) {
        this.escaped = false;
        out += ch;
        continue;
      }

      if (ch === '\\') {
        out += ch;
        if (this.inString) this.escaped = true;
        continue;
      }

      if (ch === '"') {
        this.inString = !this.inString;
        out += ch;
        continue;
      }

      if (this.inString) {
        // 模型经常在字符串里直接打真换行，JSON 里这是非法的
        if (ch === '\n') out += '\\n';
        else if (ch === '\r') out += '\\r';
        else if (ch === '\t') out += '\\t';
        else out += ch;
        continue;
      }

      if (ch === '{') this.depth++;
      else if (ch === '}') this.depth--;

      out += ch;

      if (this.depth === 0) {
        // 顶层对象收尾，后面的全是垃圾
        this.finished = true;
        break;
      }
    }

    return out;
  }

  /** 流结束。括号配平的话这里没有残留要吐。 */
  end(): string {
    return '';
  }

  /** 顶层对象是否已经完整收尾。false 说明被截断了。 */
  get complete(): boolean {
    return this.finished;
  }
}
