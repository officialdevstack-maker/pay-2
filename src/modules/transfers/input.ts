export function cleanNote(note: string | null | undefined): string | null {
  const cleaned = (note ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return cleaned.length > 0 ? cleaned : null;
}
