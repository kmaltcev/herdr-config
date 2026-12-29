"""Print the playlists in the user's Spotify library, in library order, as JSON.

Spotify's desktop app keeps them in a LevelDB cache. This only reads it, and only the records of
playlists. The format is Spotify's own and undocumented, so any surprise is reported as an error.
"""
import glob
import json
import os
import re
import sys
from urllib.parse import unquote_plus

CACHE = "~/Library/Application Support/Spotify/PersistentCache/Users/*/primary.ldb"
PREFIX = b"!pl#slc#"
PLAYLIST = re.compile(r"spotify:playlist:([A-Za-z0-9]{22})$")


def varint(data, at):
    value = shift = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 127) << shift
        if byte < 128:
            return value, at
        shift += 7


def unsnappy(data):
    _, at = varint(data, 0)
    out = bytearray()
    while at < len(data):
        tag = data[at]
        at += 1
        kind = tag & 3
        if kind == 0:
            length = tag >> 2
            if length >= 60:
                size = length - 59
                length = int.from_bytes(data[at:at + size], "little")
                at += size
            length += 1
            out += data[at:at + length]
            at += length
            continue
        if kind == 1:
            length, back = ((tag >> 2) & 7) + 4, ((tag >> 5) << 8) | data[at]
            at += 1
        else:
            size = 2 if kind == 2 else 4
            length, back = (tag >> 2) + 1, int.from_bytes(data[at:at + size], "little")
            at += size
        chunk = bytes(out[len(out) - back:][:length])
        out += (chunk * (length // back + 1))[:length]
    return bytes(out)


def block(file, offset, size):
    file.seek(offset)
    data = file.read(size + 1)
    if data[size] > 1:
        raise ValueError("unknown compression")
    return unsnappy(data[:size]) if data[size] else data[:size]


def entries(data):
    end = len(data) - 4 - 4 * int.from_bytes(data[-4:], "little")
    at, key = 0, b""
    while at < end:
        shared, at = varint(data, at)
        rest, at = varint(data, at)
        size, at = varint(data, at)
        key = key[:shared] + data[at:at + rest]
        at += rest
        yield key, data[at:at + size]
        at += size


def table(path):
    with open(path, "rb") as file:
        file.seek(-48, os.SEEK_END)
        footer = file.read(48)
        at = varint(footer, varint(footer, 0)[1])[1]  # past the metaindex handle
        offset, at = varint(footer, at)
        size, _ = varint(footer, at)
        previous = b""
        for last, handle in entries(block(file, offset, size)):
            if last[:-8] >= PREFIX and previous <= PREFIX + b"\xff":
                start, at = varint(handle, 0)
                for key, value in entries(block(file, start, varint(handle, at)[0])):
                    trailer = int.from_bytes(key[-8:], "little")
                    yield key[:-8], trailer >> 8, trailer & 255, value
            previous = last[:-8]


def log(path):
    with open(path, "rb") as file:
        data = file.read()
    at, record = 0, b""
    while at + 7 <= len(data):
        left = 32768 - at % 32768
        if left < 7:
            at += left
            continue
        size, kind = int.from_bytes(data[at + 4:at + 6], "little"), data[at + 6]
        part = data[at + 7:at + 7 + size]
        if kind == 0 or len(part) < size:
            return  # Spotify is still writing the rest
        at += 7 + size
        record = part if kind in (1, 2) else record + part
        if kind not in (1, 4):
            continue
        sequence, i = int.from_bytes(record[:8], "little"), 12
        while i < len(record):
            operation = record[i]
            size, i = varint(record, i + 1)
            key, i, value = record[i:i + size], i + size, b""
            if operation == 1:
                size, i = varint(record, i)
                value, i = record[i:i + size], i + size
            yield key, sequence, operation, value
            sequence += 1


def proto(data):
    at, fields = 0, {}
    while at < len(data):
        tag, at = varint(data, at)
        wire = tag & 7
        if wire == 0:
            value, at = varint(data, at)
        else:
            if wire == 2:
                size, at = varint(data, at)
            else:
                size = {1: 8, 5: 4}[wire]
            value, at = data[at:at + size], at + size
        fields.setdefault(tag >> 3, []).append(value)
    return fields


def text(fields, number):
    return fields.get(number, [b""])[0].decode("utf-8", "replace").strip()


def library(folder):
    newest = {}
    for read, pattern in ((table, "*.ldb"), (log, "*.log")):
        for path in glob.glob(glob.escape(folder) + "/" + pattern):
            try:
                for key, sequence, operation, value in read(path):
                    if key.startswith(PREFIX) and sequence >= newest.get(key, (0,))[0]:
                        newest[key] = (sequence, operation, value)
            except FileNotFoundError:
                pass  # Spotify merged this file into another one meanwhile

    root, me, lists = None, "", {}
    for key, (_, operation, value) in newest.items():
        if operation != 1:
            continue
        uri = key.decode("utf-8", "replace").strip("#")
        owner = re.search(r"spotify:user:([^:#]+):rootlist$", uri)
        playlist = PLAYLIST.search(uri)
        if owner:
            root, me = proto(value), owner[1]
        elif playlist:
            lists[playlist[1]] = value
    if root is None:
        raise LookupError("no library")

    found, folders, seen = [], [], set()
    for item in proto(root[5][0]).get(3, []):
        uri = text(proto(item), 1)
        playlist = PLAYLIST.match(uri)
        if uri.startswith("spotify:start-group:"):
            folders.append(unquote_plus(uri.split(":", 3)[3]))
        elif uri.startswith("spotify:end-group:"):
            folders = folders[:-1]
        elif playlist and playlist[1] in lists and playlist[1] not in seen:
            seen.add(playlist[1])
            fields = proto(lists[playlist[1]])
            name = text(proto(fields.get(3, [b""])[0]), 1)
            if name:  # one without a name was deleted by its owner
                found.append({"id": playlist[1], "name": name, "own": text(fields, 16) == me, "folder": " / ".join(folders)})
    return found


def main():
    folders = glob.glob(os.path.expanduser(CACHE))
    try:
        if not folders:
            raise LookupError("no cache")
        print(json.dumps({"ok": True, "playlists": library(max(folders, key=os.path.getmtime))}))
    except Exception as error:
        print(json.dumps({"ok": False, "error": type(error).__name__}))
        sys.exit(1)


main()
