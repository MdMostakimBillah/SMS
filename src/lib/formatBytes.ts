/**
 * Formats a byte count into a concise human-readable unit string (B, KB, MB, GB, TB).
 */
export function formatStorageBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B'
  const k = 1024
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)))
  return `${parseFloat((bytes / Math.pow(k, idx)).toFixed(1))} ${units[idx]}`
}
