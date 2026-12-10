/** Longest email address the protocol accepts (RFC 5321 path limit). */
export const EMAIL_MAXIMUM_LENGTH = 254;

/** Longest phone number, digits, spaces and a leading plus included. */
export const PHONE_MAXIMUM_LENGTH = 20;

/** A Portuguese tax number (NIF) has exactly nine digits. */
export const NIF_LENGTH = 9;

/** A Portuguese postal code is written as `0000-000`. */
export const POSTAL_CODE_LENGTH = 8;

/** Record identifiers: URL-safe characters, at most 64 of them. */
export const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Opaque tokens and keys: URL-safe characters, 16 to 128 of them. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

const WHITESPACE_PATTERN = /\s/;

const EMAIL_SEPARATOR = '@';

const EMAIL_PART_COUNT = 2;

const DOMAIN_SEPARATOR = '.';

const PHONE_PATTERN = /^\+?\d[\d ]{4,18}\d$/;

const POSTAL_CODE_PATTERN = /^\d{4}-\d{3}$/;

const NIF_PATTERN = /^\d{9}$/;

const NIF_CHECK_MODULUS = 11;

const NIF_FIRST_WEIGHT = 9;

const NIF_PAYLOAD_LENGTH = 8;

const NIF_HIGHEST_CHECK_DIGIT = 9;

/**
 * Accepts a local part and a domain separated by one @, without whitespace, where the domain has a
 * dot between other characters. String checks keep the time linear in the length of the value.
 */
export function isEmailAddress(value: string): boolean {
  if (value.length > EMAIL_MAXIMUM_LENGTH || WHITESPACE_PATTERN.test(value)) {
    return false;
  }

  const parts = value.split(EMAIL_SEPARATOR);

  if (parts.length !== EMAIL_PART_COUNT) return false;

  const [local = '', domain = ''] = parts;

  return (
    local.length > 0 &&
    domain.slice(1, domain.length - 1).includes(DOMAIN_SEPARATOR)
  );
}

export function isPhone(value: string): boolean {
  return PHONE_PATTERN.test(value);
}

export function isPostalCode(value: string): boolean {
  return POSTAL_CODE_PATTERN.test(value);
}

/** Checks the format and the check digit of a Portuguese tax number. */
export function isNif(value: string): boolean {
  if (!NIF_PATTERN.test(value)) return false;

  const digits = [...value].map(Number);

  const sum = digits
    .slice(0, NIF_PAYLOAD_LENGTH)
    .reduce(
      (total, digit, index) => total + digit * (NIF_FIRST_WEIGHT - index),
      0,
    );

  const remainder = NIF_CHECK_MODULUS - (sum % NIF_CHECK_MODULUS);

  const expected = remainder > NIF_HIGHEST_CHECK_DIGIT ? 0 : remainder;

  return digits[NIF_PAYLOAD_LENGTH] === expected;
}
