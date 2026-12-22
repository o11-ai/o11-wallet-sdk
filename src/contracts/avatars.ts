export const avatarVersion = "dylan-10.7.0-10.6.0";
export function avatarPath(seed: string) {
  return `/api/avatars/${avatarVersion}/${encodeURIComponent(seed)}.svg`;
}
/** How many of the wallet's avatar choices a number can name. */
export const maxAvatarChoice = 1200;
/** The seed of a person's nth avatar choice, counted from 1 in the order the wallet's picker shows them. The first is their default. */
export function avatarChoiceSeed(userId: string, choice: number) {
  return choice === 1 ? userId : `${userId}:avatar:${choice - 1}`;
}
/** The stored form of generated artwork. */
export const avatarImage = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
