// Query strings can carry secrets (the password-reset link holds an email and a token), so they
// never go into telemetry.
export function withoutQuery(url: string): string {
  return url.split(/[?#]/)[0];
}
