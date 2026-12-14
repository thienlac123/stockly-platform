export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function toNameKey(normalizedName: string): string {
  return normalizedName.toLowerCase();
}
