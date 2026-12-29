// Accept Spotify's Share link (including localized links) or a playlist URI.
// Keeping only the ID discards share/tracking parameters.
export function playlistId(link) {
  const value = String(link ?? "").trim();
  const uri = /^spotify:playlist:([A-Za-z0-9]{22})$/.exec(value);
  const web = /^https:\/\/open\.spotify\.com\/(?:intl-[a-zA-Z-]+\/)?playlist\/([A-Za-z0-9]{22})\/?(?:[?#][^\s]*)?$/.exec(value);
  return (uri ?? web)?.[1] ?? null;
}

// Liked Songs isn't a playlist and has no ID of its own.
export const LIKED = { id: "liked", name: "Liked Songs" };
export const pinUri = pin => pin.id === LIKED.id ? "spotify:collection:tracks" : "spotify:playlist:" + pin.id;

export function readPins(text) {
  if (text === null) return [LIKED];
  const list = JSON.parse(text);
  if (!Array.isArray(list) || list.some(p => !p || typeof p.name !== "string" || !p.name.trim() ||
      typeof p.id !== "string" || !(p.id === LIKED.id || /^[A-Za-z0-9]{22}$/.test(p.id)))) {
    throw new Error("The pinned playlists file contains an invalid entry.");
  }
  return list;
}

// `field` of an error: which field of the form is wrong.
export function pinPlaylist(pins, name, link) {
  const id = playlistId(link);
  if (!id) throw Object.assign(new Error("Paste a Spotify playlist link or spotify:playlist: URI."), { field: "link" });
  name = String(name ?? "").trim();
  if (!name) throw Object.assign(new Error("Give the playlist a name."), { field: "name" });
  if (pins.some(p => p.id === id)) return pins.map(p => p.id === id ? { id, name } : p);
  return [...pins, { id, name }];
}

// Liked Songs goes on top, any other playlist to the end.
export function togglePin(pins, { id, name }) {
  if (pins.some(p => p.id === id)) return pins.filter(p => p.id !== id);
  return id === LIKED.id ? [LIKED, ...pins] : [...pins, { id, name }];
}
