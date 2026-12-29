import "server-only";

const REMOVED = "[removed]";

/** Kannada and Devanagari digits to 0-9, so the checks below and the model see one kind of digit. */
function plainDigits(text: string): string {
  return text
    .replace(/[\u0966-\u096f]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[\u0ce6-\u0cef]/g, (d) => String(d.charCodeAt(0) - 0x0ce6));
}

/**
 * Takes phone numbers, account and card numbers, UPI ids, emails and bank codes out of her words
 * before they are stored or sent to Gemini. A real amount never has nine digits.
 */
const DATE_PREFIX = /^(?:(?:0?[1-9]|[12]\d|3[01])[-.](?:0?[1-9]|1[0-2])[-.](?:19|20)\d{2}|(?:19|20)\d{2}[-.](?:0?[1-9]|1[0-2])[-.](?:0?[1-9]|[12]\d|3[01]))(?=\s)/;

export function removePrivateNumbers(text: string): string {
  return plainDigits(text)
    .replace(/[^\s@]+@[^\s@]+/g, REMOVED)
    .replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/gi, REMOVED)
    .replace(/\+?\d(?:[\s().-]{0,2}\d){8,}/g, (match) => {
      const date = DATE_PREFIX.exec(match);
      if (!date) return REMOVED;
      const rest = match.slice(date[0].length);
      return date[0] + rest.replace(/\+?\d(?:[\s().-]{0,2}\d){8,}/g, REMOVED);
    });
}
