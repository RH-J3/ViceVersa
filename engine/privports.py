# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import os
import platform
import stat
import sys

FREE_PORTS_FROM = (10, 14)

def mac_version(mac_ver=None):
    try:
        text = (mac_ver or platform.mac_ver)()[0]
    except Exception:
        return None
    parts = []
    for p in str(text or '').strip().split('.'):
        if not p.isdigit():
            return None
        parts.append(int(p))
    return tuple(parts) if parts else None

def old_mac_ports(sys_platform=None, mac_ver=None, geteuid=None):
    if (sys_platform or sys.platform) != 'darwin':
        return False
    version = mac_version(mac_ver)
    if version is None or version >= FREE_PORTS_FROM:
        return False
    try:
        return (geteuid or os.geteuid)() != 0
    except (AttributeError, OSError):
        return True

def sudo_owner(environ=None, geteuid=None, sys_platform=None):
    plat = sys_platform or sys.platform
    if plat != 'darwin' and not plat.startswith('linux'):
        return None
    try:
        if (geteuid or os.geteuid)() != 0:
            return None
    except (AttributeError, OSError):
        return None
    env = os.environ if environ is None else environ
    try:
        uid = int(str(env.get('SUDO_UID', '')).strip())
    except ValueError:
        return None
    if uid <= 0:
        return None
    try:
        gid = int(str(env.get('SUDO_GID', '')).strip())
    except ValueError:
        gid = -1
    return uid, gid if gid > 0 else -1

def _inside(data, path):
    try:
        if os.path.commonpath([data, path]) != data:
            return False
    except ValueError:
        return False
    rel = os.path.relpath(path, data)
    cur = data
    for part in ([] if rel == '.' else rel.split(os.sep)[:-1]):
        if part in ('', '.', '..'):
            return False
        cur = os.path.join(cur, part)
        try:
            if not stat.S_ISDIR(os.lstat(cur).st_mode):
                return False
        except OSError:
            return False
    return True

def give_back(data, paths=None, owner=None, recurse=True, chown=None):
    owner = owner if owner is not None else sudo_owner()
    if not owner:
        return 0
    uid, gid = owner
    chown = chown or os.chown
    data = os.path.abspath(str(data))
    try:
        if stat.S_ISLNK(os.lstat(data).st_mode):
            return 0
    except OSError:
        return 0
    changed = [0]
    names = {}

    def names_inside(st):
        if not names:
            names[None] = 0
            for folder, dirs, files in os.walk(data, followlinks=False):
                for name in files:
                    try:
                        s = os.lstat(os.path.join(folder, name))
                    except OSError:
                        continue
                    if stat.S_ISREG(s.st_mode) and s.st_nlink > 1:
                        names[s.st_dev, s.st_ino] = names.get((s.st_dev, s.st_ino), 0) + 1
        return names.get((st.st_dev, st.st_ino), 0)

    def fix(path):
        try:
            st = os.lstat(path)
        except OSError:
            return None
        if stat.S_ISLNK(st.st_mode):
            return None
        if not stat.S_ISDIR(st.st_mode) and st.st_nlink > 1 and names_inside(st) < st.st_nlink:
            return st
        if st.st_uid == 0:
            try:
                chown(path, uid, gid, follow_symlinks=False)
                changed[0] += 1
            except (OSError, NotImplementedError):
                pass
        return st

    for target in (paths if paths is not None else [data]):
        target = os.path.abspath(str(target))
        if not _inside(data, target):
            continue
        st = fix(target)
        if st is None or not recurse or not stat.S_ISDIR(st.st_mode):
            continue
        for folder, dirs, files in os.walk(target, followlinks=False):
            if not _inside(data, folder):
                dirs[:] = []
                continue
            for name in dirs + files:
                fix(os.path.join(folder, name))
    return changed[0]
