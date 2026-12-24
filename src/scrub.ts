/** Removes board codes from anything about to be sent to Sentry. */
export function scrub<T>(value: T): T {
  return JSON.parse(JSON.stringify(value).replace(/#\/b\/[a-z0-9]+/g, "#/b/[board]").replace(/"code":"[a-z0-9]{16}"/g, '"code":"[board]"'));
}
