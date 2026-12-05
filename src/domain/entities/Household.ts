export interface Household {
  id: string;
  name: string;
  currency: string;
  inviteCode: string;
}

export interface HouseholdMember {
  userId: string;
  /** Nombre elegido por el miembro o, si no puso, la parte del e-mail antes de la @. */
  displayName: string;
  role: 'owner' | 'member';
  joinedAt: string;
  isMe: boolean;
}

/**
 * Nombre para mostrar de un usuario del hogar ("Mamá", "vos"). `null` es un
 * registro viejo sin dato; un id que ya no es miembro es una cuenta borrada.
 */
export function memberLabel(userId: string | null | undefined, members: readonly HouseholdMember[]): string {
  if (!userId) return 'sin registro';
  const member = members.find((m) => m.userId === userId);
  if (!member) return 'un ex miembro';
  return member.isMe ? `${member.displayName} (vos)` : member.displayName;
}
