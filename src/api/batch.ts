/** The API rejects URLs of 4096 characters or more; keep a margin. */
export const MAX_URL_LENGTH = 4000;

const ITEM_ID = /^[A-Za-z0-9_@]+$/;

export function assertItemId(id: string): void {
  if (!ITEM_ID.test(id)) throw new Error(`Invalid item id: ${JSON.stringify(id)}`);
}

/**
 * Splits item ids into groups whose request URL stays under maxLength.
 * fixedLength is the URL length with an empty id list.
 */
export function chunkIds(ids: readonly string[], fixedLength: number, maxLength = MAX_URL_LENGTH): string[][] {
  const chunks: string[][] = [];
  let current: string[] = [];
  let length = fixedLength;
  for (const id of ids) {
    assertItemId(id);
    const added = id.length + (current.length > 0 ? 1 : 0);
    if (current.length > 0 && length + added > maxLength) {
      chunks.push(current);
      current = [];
      length = fixedLength;
    }
    if (length + id.length + (current.length > 0 ? 1 : 0) > maxLength) {
      throw new Error(`Item id too long for a single request: ${id}`);
    }
    length += id.length + (current.length > 0 ? 1 : 0);
    current.push(id);
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}
