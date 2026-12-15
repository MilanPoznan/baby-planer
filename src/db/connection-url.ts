/**
 * Supabase shows the connection string with the password as typed. A password with characters
 * such as `@ # / ? : %` or a space breaks URL parsing, so the password part (between the user's
 * `:` and the last `@`) is percent-encoded here. A password that is already encoded stays as it is.
 */
export function encodeDatabaseUrl(url: string): string {
  const match = url.match(/^(postgres(?:ql)?:\/\/[^:@/]+:)(.*)@([^@]*)$/);
  if (!match) return url;
  const [, head, password, rest] = match as unknown as [string, string, string, string];
  return `${head}${isEncoded(password) ? password : encodeURIComponent(password)}@${rest}`;
}

function isEncoded(text: string): boolean {
  try {
    return encodeURIComponent(decodeURIComponent(text)) === text;
  } catch {
    return false; // a lone "%" is not valid percent-encoding
  }
}

/** Database error codes worth a plain explanation (never the error text: it can echo the URL). */
export const CONNECTION_ERRORS: Readonly<Record<string, string>> = {
  "28P01": "pogrešna lozinka",
  "28000": "korisnik ne postoji ili nema pristup",
  "3D000": "baza ne postoji",
  ENOTFOUND: "adresa servera nije pronađena",
  ECONNREFUSED: "server odbija vezu",
  ETIMEDOUT: "server ne odgovara",
  CONNECT_TIMEOUT: "server ne odgovara",
};
