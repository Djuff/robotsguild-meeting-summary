import { z } from "zod";

export const MAX_TRANSCRIPT_CODE_POINTS = 50_000;
export const MAX_REQUEST_BYTES = 1_048_576;

export const summarizeRequestSchema = z
  .object({ text: z.string() })
  .strict();

export const meetingTaskSchema = z
  .object({
    action: z.string(),
    assignee: z.string().nullable(),
    deadline: z.string().nullable(),
  })
  .strict();

export const meetingSummarySchema = z
  .object({
    summary: z.string(),
    tasks: z.array(meetingTaskSchema),
  })
  .strict();

export const errorCodeSchema = z.enum([
  "INVALID_REQUEST",
  "BODY_TOO_LARGE",
  "UNSUPPORTED_MEDIA_TYPE",
  "EMPTY_TEXT",
  "TEXT_TOO_LONG",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
  "MODEL_RESPONSE_ERROR",
  "SERVICE_UNAVAILABLE",
  "PROCESSING_TIMEOUT",
]);

export const errorResponseSchema = z
  .object({
    error: z
      .object({
        code: errorCodeSchema,
        message: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export type SummarizeRequest = z.infer<typeof summarizeRequestSchema>;
export type MeetingTask = z.infer<typeof meetingTaskSchema>;
export type MeetingSummary = z.infer<typeof meetingSummarySchema>;
export type MeetingErrorCode = z.infer<typeof errorCodeSchema>;
export type MeetingError = z.infer<typeof errorResponseSchema>;

/** Count Unicode code points and stop after the first value above `stopAfter`. */
export function countCodePoints(
  value: string,
  stopAfter = MAX_TRANSCRIPT_CODE_POINTS + 1,
): number {
  let count = 0;
  for (const _point of value) {
    count += 1;
    if (count >= stopAfter) return count;
  }
  return count;
}

export function isWellFormedUnicode(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      return false;
    }
  }
  return true;
}

export function isUsableMeetingSummary(value: unknown): value is MeetingSummary {
  const parsed = meetingSummarySchema.safeParse(value);
  if (!parsed.success) return false;

  return (
    parsed.data.summary.trim().length > 0 &&
    parsed.data.tasks.every(
      (task) =>
        task.action.trim().length > 0 &&
        (task.assignee === null || task.assignee.trim().length > 0) &&
        (task.deadline === null || task.deadline.trim().length > 0),
    )
  );
}
