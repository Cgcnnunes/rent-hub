const PLUS_PATTERN = /\+/g;

const SLASH_PATTERN = /\//g;

const PADDING_PATTERN = /={1,2}$/;

const URL_SAFE_PATTERN = /^[A-Za-z0-9_-]*$/;

const MINUS_PATTERN = /-/g;

const UNDERSCORE_PATTERN = /_/g;

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';

  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary)
    .replace(PLUS_PATTERN, '-')
    .replace(SLASH_PATTERN, '_')
    .replace(PADDING_PATTERN, '');
}

export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!URL_SAFE_PATTERN.test(value)) return null;

  try {
    const binary = atob(
      value.replace(MINUS_PATTERN, '+').replace(UNDERSCORE_PATTERN, '/'),
    );

    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }

    return bytes;
  } catch {
    return null;
  }
}
