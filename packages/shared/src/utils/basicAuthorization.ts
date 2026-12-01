/** Encodes the credentials as UTF-8, the only charset RFC 7617 defines (section 2.1). */
export const toBasicAuthorization = (username: string, password: string) =>
  `Basic ${btoa(
    String.fromCharCode(...new TextEncoder().encode(`${username}:${password}`)),
  )}`
