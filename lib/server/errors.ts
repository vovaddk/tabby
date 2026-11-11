export type AppErrorCode = "invalid" | "not_found" | "forbidden" | "conflict" | "rate_limited";

/** An error whose message is safe to show to the user. */
export class AppError extends Error {
  override name = "AppError";
  constructor(
    public readonly code: AppErrorCode,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}
