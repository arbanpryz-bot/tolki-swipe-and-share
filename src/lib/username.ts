// Usernames are the only sign-in name. Each maps to a hidden address that is never shown.
export const normalizeUsername = (raw: string) => raw.trim().replace(/^@/, "").toLowerCase();

export function usernameError(username: string): string | null {
  if (username.length < 3 || username.length > 20) return "Username must be 3–20 characters";
  if (!/^[a-z0-9]+([._][a-z0-9]+)*$/.test(username))
    return "Use letters, numbers, dots or underscores only";
  return null;
}

export const usernameToEmail = (username: string) => `${username}@tolki.app`;

// The owner account, the only one allowed into /owner. The database checks the same name.
export const OWNER_USERNAME = "arbanpryz";

// The name shown on a feed video: display name, or the username without @ when it is empty.
export const feedName = (displayName: string | null | undefined, username: string) =>
  displayName?.trim() || username;
