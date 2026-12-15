export function isPhoneOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username && !url.password &&
      url.pathname === '/' && !url.search && !url.hash &&
      !/^(?:localhost\.?$|.+\.localhost\.?$|127\.|0\.0\.0\.0$|\[(?:::1|::|::ffff:7f[\da-f]{2}:[\da-f]{1,4})\]$)/i.test(url.hostname);
  } catch {
    return false;
  }
}
