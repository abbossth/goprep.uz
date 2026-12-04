/**
 * BullMQ retry bookkeeping. While a job is being processed, `attemptsMade` counts the attempts
 * that already failed before this one, so the current attempt is the last when
 * `attemptsMade + 1 >= attempts`.
 */
export function isFinalAttempt(attemptsMade: number, maxAttempts: number | undefined): boolean {
  return attemptsMade + 1 >= Math.max(1, maxAttempts ?? 1);
}

/** Status/message to store after a failed attempt. Only the last attempt is shown as FAILED. */
export function failureState(params: {
  attemptsMade: number;
  maxAttempts: number | undefined;
  unrecoverable: boolean;
  message: string;
}): { status: 'FAILED' | 'QUEUED'; errorMessage: string; final: boolean } {
  const final = params.unrecoverable || isFinalAttempt(params.attemptsMade, params.maxAttempts);
  if (final) {
    return { status: 'FAILED', errorMessage: params.message, final: true };
  }
  const attempt = params.attemptsMade + 1;
  return {
    status: 'QUEUED',
    errorMessage: `Attempt ${attempt}/${params.maxAttempts} failed, retrying: ${params.message}`,
    final: false,
  };
}
