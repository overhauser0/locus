import crypto from 'crypto';

/** Constant-time string comparison using SHA-256 hashes. */
export const timingSafeCompare = (
  input: string | undefined | null,
  expected: string | undefined | null,
): boolean => {
  if (!input || !expected) return false;
  const inputHash = crypto.createHash('sha256').update(input).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(inputHash, expectedHash);
};
