# Save Garage - Copyright (C) 2026 NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import os

STD_FDS = (0, 1, 2)

def broken(fd):
    try:
        os.fstat(fd)
        return False
    except OSError:
        return True

def repair(fds=STD_FDS):
    if os.name == 'nt':
        return []
    fixed = []
    for fd in fds:
        try:
            if not broken(fd):
                continue
            null = os.open(os.devnull, os.O_RDWR)
            if null != fd:
                os.dup2(null, fd)
                os.close(null)
            os.set_inheritable(fd, True)
            fixed.append(fd)
        except OSError:
            pass
    return fixed
