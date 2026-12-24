// Usernames are the only sign-in name. Each maps to a hidden address that is never shown.
export const normalizeUsername = (raw: string) => raw.trim().replace(/^@/, "").toLowerCase();

export function usernameError(username: string): string | null {
  if (username.length < 3 || username.length > 20) return "Username must be 3–20 characters";
  if (!/^[a-z0-9]+([._][a-z0-9]+)*$/.test(username))
    return "Use letters, numbers, dots or underscores only";
  return null;
}

export const usernameToEmail = (username: string) => `${username}@tolki.app`;
