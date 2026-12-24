import {
  MAX_REQUEST_BYTES,
  MAX_TRANSCRIPT_CODE_POINTS,
  countCodePoints,
  isWellFormedUnicode,
  summarizeRequestSchema,
} from "@/lib/meeting";
import {
  ModelResponseError,
  ModelTimeoutError,
  ModelUnavailableError,
  summarizeMeeting,
} from "@/lib/server/model";
import {
  RateLimitUnavailableError,
  checkRateLimit,
} from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

type ApiErrorCode =
  | "INVALID_REQUEST"
  | "BODY_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "EMPTY_TEXT"
  | "TEXT_TOO_LONG"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "MODEL_RESPONSE_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "PROCESSING_TIMEOUT";

function jsonResponse(
  value: unknown,
  status: number,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers(extraHeaders);
  headers.set("Cache-Control", "no-store");
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(value), { status, headers });
}

function errorResponse(
  code: ApiErrorCode,
  message: string,
  status: number,
  extraHeaders?: HeadersInit,
): Response {
  return jsonResponse({ error: { code, message } }, status, extraHeaders);
}

function isJsonUtf8ContentType(header: string | null): boolean {
  if (!header) return false;
  const [mediaType, ...parameters] = header.split(";");
  if (mediaType.trim().toLowerCase() !== "application/json") return false;

  return parameters.every((parameter) =>
    /^\s*charset\s*=\s*(?:"utf-8"|utf-8)\s*$/i.test(parameter),
  );
}

async function readBodyWithinLimit(
  request: Request,
): Promise<{ bytes: Uint8Array } | { tooLarge: true } | { invalid: true }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declaredLength = Number(contentLength);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
      return { tooLarge: true };
    }
  }

  if (!request.body) return { bytes: new Uint8Array() };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_REQUEST_BYTES) {
        void reader.cancel().catch(() => undefined);
        return { tooLarge: true };
      }
      chunks.push(value);
    }
  } catch {
    return { invalid: true };
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes };
}

export async function POST(request: Request): Promise<Response> {
  if (!isJsonUtf8ContentType(request.headers.get("content-type"))) {
    return errorResponse(
      "UNSUPPORTED_MEDIA_TYPE",
      "Отправьте данные в формате JSON UTF-8.",
      415,
    );
  }

  const body = await readBodyWithinLimit(request);
  if ("tooLarge" in body) {
    return errorResponse(
      "BODY_TOO_LARGE",
      "Размер запроса превышает 1 МиБ.",
      413,
    );
  }
  if ("invalid" in body) {
    return errorResponse(
      "INVALID_REQUEST",
      "Не удалось прочитать запрос. Проверьте текст и повторите попытку.",
      400,
    );
  }

  let decodedBody: string;
  try {
    decodedBody = new TextDecoder("utf-8", { fatal: true }).decode(body.bytes);
  } catch {
    return errorResponse(
      "INVALID_REQUEST",
      "Запрос должен содержать корректный текст UTF-8.",
      400,
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(decodedBody);
  } catch {
    return errorResponse(
      "INVALID_REQUEST",
      "Не удалось прочитать запрос. Проверьте формат и повторите попытку.",
      400,
    );
  }

  const requestData = summarizeRequestSchema.safeParse(payload);
  if (!requestData.success || !isWellFormedUnicode(requestData.data.text)) {
    return errorResponse(
      "INVALID_REQUEST",
      "Укажите текст встречи в правильном формате.",
      400,
    );
  }

  const { text } = requestData.data;
  if (text.trim().length === 0) {
    return errorResponse("EMPTY_TEXT", "Вставьте текст встречи.", 422);
  }
  if (countCodePoints(text) > MAX_TRANSCRIPT_CODE_POINTS) {
    return errorResponse(
      "TEXT_TOO_LONG",
      "Сократите текст до 50 000 символов.",
      422,
    );
  }

  let quota;
  try {
    quota = await checkRateLimit(request);
  } catch (error) {
    if (error instanceof RateLimitUnavailableError) {
      return errorResponse(
        "SERVICE_UNAVAILABLE",
        "Сейчас не удалось проверить лимит запросов. Повторите попытку позже.",
        503,
      );
    }
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Сервис временно недоступен. Повторите попытку позже.",
      503,
    );
  }

  if (!quota.allowed) {
    return errorResponse(
      "RATE_LIMITED",
      "Лимит запросов исчерпан. Попробуйте позже.",
      429,
      { "Retry-After": String(quota.retryAfterSeconds) },
    );
  }

  const requestDeadline = AbortSignal.timeout(50_000);
  const signal = AbortSignal.any([request.signal, requestDeadline]);

  try {
    const summary = await summarizeMeeting(text, signal);
    return jsonResponse(summary, 200);
  } catch (error) {
    if (error instanceof ModelTimeoutError || requestDeadline.aborted) {
      return errorResponse(
        "PROCESSING_TIMEOUT",
        "Обработка заняла слишком много времени. Повторите попытку.",
        504,
      );
    }
    if (error instanceof ModelResponseError) {
      return errorResponse(
        "MODEL_RESPONSE_ERROR",
        "Не удалось получить полный итог встречи. Повторите попытку.",
        502,
      );
    }
    if (error instanceof ModelUnavailableError) {
      return errorResponse(
        "SERVICE_UNAVAILABLE",
        "Сейчас не удалось обработать встречу. Повторите попытку позже.",
        503,
      );
    }
    return errorResponse(
      "INTERNAL_ERROR",
      "Не удалось обработать встречу. Повторите попытку.",
      500,
    );
  }
}
