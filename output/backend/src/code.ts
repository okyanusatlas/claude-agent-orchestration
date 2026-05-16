import { randomBytes } from "crypto";

const ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const CODE_LENGTH = 7;

/**
 * Generates a cryptographically random 7-character short code using
 * the alphabet [a-zA-Z0-9] (62 characters, ~3.5 trillion possibilities).
 *
 * Uses rejection sampling to eliminate modulo bias: bytes >= 248 are
 * discarded so each of the 62 alphabet characters has equal probability.
 */
export function generateCode(): string {
  // 62 chars fit in values 0-61; max unbiased value = floor(256/62)*62 - 1 = 247
  const MAX_UNBIASED = Math.floor(256 / ALPHABET.length) * ALPHABET.length;

  let code = "";
  while (code.length < CODE_LENGTH) {
    const bytes = randomBytes(CODE_LENGTH * 2); // generous buffer
    for (let i = 0; i < bytes.length && code.length < CODE_LENGTH; i++) {
      const byte = bytes[i];
      if (byte < MAX_UNBIASED) {
        code += ALPHABET[byte % ALPHABET.length];
      }
    }
  }
  return code;
}
