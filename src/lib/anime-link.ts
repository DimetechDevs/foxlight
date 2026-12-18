const prefix = 'kitsune://anime/';

export function animeLink(id: number) {
  return `${prefix}${id}`;
}

export function sharedAnimeId(text: string): number | null {
  const match = text.match(/(?:^|\s)kitsune:\/\/anime\/([1-9]\d*)(?=\s|$)/i);
  const id = Number(match?.[1]);
  return Number.isSafeInteger(id) ? id : null;
}
