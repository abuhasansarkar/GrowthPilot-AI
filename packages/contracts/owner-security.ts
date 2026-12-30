const week = 7 * 24 * 60 * 60 * 1000;
export function ownerAccess(
  user: { twoFactorEnabled?: boolean | null; createdAt: Date },
  now = Date.now(),
) {
  const age = now - user.createdAt.getTime();
  return !!user.twoFactorEnabled || (age >= 0 && age < week);
}
