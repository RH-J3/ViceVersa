# Copyright (C) 2026 LotteWS. GNU GPL v3; see LICENSE.
from __future__ import annotations

import copy
from pathlib import Path

from .common import ToolError, canonical, now, read_json, safe_file, sha, write_json
from .errors import CodedError, NetFailure
from .storage import atoms_of, reference_fingerprint
from .transport import ServiceError

def named(exc, filename, index, total, piece):
    note = "; in %s (container %d of %d), %s" % (filename, index + 1, total, piece)
    exc.args = (str(exc) + note,)
    if isinstance(exc, CodedError):
        exc.detail = (exc.detail or exc.code) + note
    return exc

def backup(storage, out):
    out = Path(out).resolve()
    out.mkdir(parents=True, exist_ok=False)
    target = copy.deepcopy(storage.target)
    target["xuid"] = storage.identity.xuid
    write_json(out / "title_metadata.json", target)
    containers, pages = storage.list_containers()
    names = [c.get("fileName") for c in containers]
    twice = sorted({str(n) for n in names if names.count(n) > 1})
    if twice:
        raise CodedError("xbox_save_ambiguous", "%s: the Xbox cloud's container list has %d entries with this fileName"
                         % (twice[0], names.count(twice[0])))
    write_json(out / "container-index.json", pages)
    inventory = {}
    def save(relative, data):
        path = safe_file(out, relative)
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as f:
            f.write(data)
        inventory[relative] = {"size": len(data), "sha256": sha(data)}
    records = []
    for index, container in enumerate(containers):
        filename = container["fileName"]
        try:
            manifest, response = storage.manifest(filename)
        except (ServiceError, NetFailure) as exc:
            raise named(exc, filename, index, len(containers), "its file list")
        prefix = f"containers/{index:04d}"
        manifest_path = prefix + "/manifest.raw.json"
        save(manifest_path, response.content)
        record = {"container": container, "manifest_path": manifest_path,
                  "etag": response.headers.get("etag") or container.get("etag"),
                  "manifest_fingerprint": reference_fingerprint(manifest), "atoms": []}
        for ai, atom in enumerate(atoms_of(manifest)):
            try:
                data = storage.download(atom["atom"])
            except (ServiceError, NetFailure) as exc:
                raise named(exc, filename, index, len(containers), "piece %d of %d (%s)" % (ai + 1, len(atoms_of(manifest)), atom["name"]))
            if "size" in atom and atom["size"] != len(data):
                raise ToolError("Atom download size differs from manifest; backup incomplete")
            relative = f"{prefix}/atoms/{ai:04d}.bin"
            save(relative, data)
            record["atoms"].append({**atom, "path": relative, "size": len(data), "sha256": sha(data)})
        try:
            again, rr = storage.manifest(filename)
        except (ServiceError, NetFailure) as exc:
            raise named(exc, filename, index, len(containers), "its file list, read again after its pieces")
        if canonical(again) != canonical(manifest) or (record["etag"] and rr.headers.get("etag") and record["etag"] != rr.headers["etag"]):
            raise ToolError("Container changed while downloading; backup incomplete, retry to a new directory")
        records.append(record)
    latest, _ = storage.list_containers()
    if canonical(latest) != canonical(containers):
        raise ToolError("Container index changed during backup; backup incomplete")
    for name in ("title_metadata.json", "container-index.json"):
        raw = (out / name).read_bytes()
        inventory[name] = {"size": len(raw), "sha256": sha(raw)}
    result = {"schema": 1, "complete": True, "created_utc": now(), "target": target,
              "environment": storage.http.audit.environment, "containers": records, "files": inventory}
    write_json(out / "backup.json", result, exclusive=True)
    verify(out)
    return result

def verify(root):
    root = Path(root).resolve()
    result = read_json(root / "backup.json")
    if result.get("schema") != 1 or result.get("complete") is not True or not isinstance(result.get("files"), dict):
        raise ToolError("Backup is incomplete or has an unsupported schema")
    for relative, item in result["files"].items():
        path = safe_file(root, relative)
        raw = path.read_bytes()
        if len(raw) != item["size"] or sha(raw) != item["sha256"]:
            raise ToolError("Backup integrity mismatch: " + relative)
    if read_json(root / "title_metadata.json") != result["target"]:
        raise ToolError("Backup target metadata mismatch")
    names = set()
    for c in result["containers"]:
        name = c["container"]["fileName"]
        if name in names or c["manifest_path"] not in result["files"]:
            raise ToolError("Invalid backup container inventory")
        names.add(name)
        manifest = read_json(safe_file(root, c["manifest_path"]))
        atoms = atoms_of(manifest)
        if c["manifest_fingerprint"] != reference_fingerprint(manifest) or len(atoms) != len(c["atoms"]):
            raise ToolError("Backup manifest/reference mismatch")
        for a, saved in zip(atoms, c["atoms"]):
            if a["name"] != saved["name"] or a["atom"] != saved["atom"]:
                raise ToolError("Backup Atom reference mismatch")
            info = result["files"].get(saved["path"])
            if info != {"size": saved["size"], "sha256": saved["sha256"]}:
                raise ToolError("Backup Atom inventory mismatch")
            if "size" in a and a["size"] != saved["size"]:
                raise ToolError("Backup Atom size mismatch")
    return result

def container_names(backup_data, limit=20):
    names = [str(c["container"].get("fileName")) for c in backup_data["containers"]]
    return ", ".join(names[:limit]) + (", and %d more" % (len(names) - limit) if len(names) > limit else "")

def select_container(backup_data, filename, where="download", fold_case=False):
    containers = backup_data["containers"]
    exact = [c for c in containers if c["container"]["fileName"] == filename]
    other = [c for c in containers if c["container"]["fileName"] != filename
             and str(c["container"]["fileName"]).casefold() == str(filename).casefold()]
    if len(exact) == 1 and not other:
        return exact[0]
    if fold_case and not exact and len(other) == 1:
        return other[0]
    place = "the Xbox cloud's container list, read again just before sending" if where == "cloud" else "the download's backup"
    detail = ("%s: %d container(s) in %s have this fileName, %d more only in other upper/lower case (%s); it lists %d: %s"
              % (filename, len(exact), place, len(other), ", ".join(str(c["container"]["fileName"]) for c in other) or "none",
                 len(containers), container_names(backup_data) or "none"))
    if len(exact) > 1 or (exact and other) or (fold_case and len(other) > 1):
        raise CodedError("xbox_save_ambiguous", detail)
    raise CodedError("xbox_save_not_in_cloud" if where == "cloud" else "xbox_no_such_slot", detail)
