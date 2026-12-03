// Appends `saved=1` to a redirect URL so the page it lands on can show a
// SavedBadge (see @/components/ui) — for a save whose action redirects
// back to the same page, where nothing else visibly changes to confirm
// it actually happened.
export function withSaved(url: string): string {
  return url.includes("?") ? `${url}&saved=1` : `${url}?saved=1`;
}
