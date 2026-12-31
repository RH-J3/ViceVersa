#!/usr/bin/env python3
import argparse
import ipaddress
import json
import os
import socket
import time
import sqlite3
import struct
import subprocess
import sys
import threading
from contextlib import closing
from pathlib import Path
from poc.dt_layout import root_manifest, existing_payload, user_registry_file

from poc.dt_download import ACCOUNT_REGISTRY
from poc.dt_metadata import sync_other_metadata, sync_upload_metadata, validate_payload
from poc.dt_pair import save_prefix
from poc.dt_ppr_client import derive_with_oracle
from poc.dt_psk_client import recv_exact, recv_record, send_record

class LocalIPv6Unavailable(ValueError):

    def __init__(self, adapter):
        self.adapter = adapter
        super().__init__("no link-local IPv6 address on the network adapter used by this connection")

class Tee:
    def __init__(self, path):
        self.stream = open(path, "w", buffering=1)

    def write(self, data):
        sys.__stdout__.write(data)
        self.stream.write(data)
        return len(data)

    def flush(self):
        sys.__stdout__.flush()
        self.stream.flush()

SETUP_TAG = "[setup] "

def setup_failed(op, exc, role, proto=None, port=None, address=None, path=None):
    info = {"op": op, "role": role, "proto": proto, "port": port, "address": address, "path": path,
            "type": type(exc).__name__, "errno": getattr(exc, "errno", None), "winerror": getattr(exc, "winerror", None),
            "message": getattr(exc, "strerror", None) or str(exc)}
    try:
        print(SETUP_TAG + json.dumps({k: v for k, v in info.items() if v is not None}), flush=True)
    except Exception:
        pass

def listen_socket(family, kind, address, port, role, ipv6_only=False, reuse=True):
    proto = "tcp" if kind == socket.SOCK_STREAM else "udp"
    op = "socket"
    sock = None
    try:
        sock = socket.socket(family, kind)
        op = "setsockopt"
        if reuse:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        if ipv6_only:
            sock.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
        op = "bind"
        sock.bind((address, port))
        if kind == socket.SOCK_STREAM:
            op = "listen"
            sock.listen(1)
    except OSError as exc:
        if sock is not None:
            sock.close()
        setup_failed(op, exc, role, proto, port, address)
        raise
    return sock

COMMAND_STATE = {"lock": threading.Lock(), "active": False, "sequence": 0}
POWER_EVENT = threading.Event()

def submit_packet(plaintext):
    with COMMAND_STATE["lock"]:
        if not COMMAND_STATE["active"]:
            print("[dt] no active command session")
            return
        sequence = COMMAND_STATE["sequence"]
        send_record(
            COMMAND_STATE["sock"],
            COMMAND_STATE["key"],
            COMMAND_STATE["nonce"],
            sequence,
            plaintext,
        )
        COMMAND_STATE["sequence"] += 1
        print(f"[dt] submitted {len(plaintext)} bytes; next sequence {sequence + 1}")

def send_command_record(sock, key, nonce, sequence, plaintext):
    with COMMAND_STATE["lock"]:
        send_record(sock, key, nonce, sequence, plaintext)
        COMMAND_STATE["sequence"] = sequence + 1

def interactive_console():
    while True:
        try:
            line = input("[dt] ").strip()
        except EOFError:
            if os.environ.get("DT_EXIT_ON_EOF") == "1":
                os._exit(0)
            return
        if line == "status":
            print(f"[dt] active={COMMAND_STATE['active']} next_sequence={COMMAND_STATE['sequence']} sub={COMMAND_STATE.get('sub')}")
        elif line == "metadata":
            print(f"[dt] using {METADATA_PATH}")
        elif line == "klog":
            path = Path("klog.txt")
            if path.exists():
                lines = [x for x in path.read_text(errors="replace").splitlines() if "DATA TRANSFER" in x]
                for entry in lines[-40:]:
                    print(entry)
        elif line == "power":
            POWER_EVENT.set()
            print("[dt] power-button simulation signalled")
        elif line.startswith("submit "):
            try:
                submit_packet(bytes.fromhex(line.split(maxsplit=1)[1]))
            except ValueError as exc:
                print(f"[dt] invalid hex: {exc}")
        elif line.startswith("respond "):
            try:
                parts = line.split()
                cmd = int(parts[1], 0)
                result = int(parts[2], 0)
                body = bytes.fromhex(parts[3]) if len(parts) > 3 else b""
                version = int(parts[4], 0) if len(parts) > 4 else 0x130
                sub = int(parts[5], 0) if len(parts) > 5 else COMMAND_STATE.get("sub", 2)
                submit_packet(struct.pack("<BBHIQ", cmd, sub, version, result, len(body)) + body)
            except (ValueError, IndexError) as exc:
                print(f"[dt] usage: respond <cmd> <result> [body hex] [version] ({exc})")
        elif line in ("quit", "exit"):
            os._exit(0)
        elif line:
            print("[dt] commands: status, metadata, klog, power, submit <hex>, respond <cmd> <result> [body] [version], quit")

def configured_host_name():
    value = os.environ.get("DT_HOST_NAME", "Save Garage").strip()
    try:
        encoded = value.encode("ascii")
    except UnicodeEncodeError as exc:
        raise ValueError("upload display name must contain only printable ASCII characters") from exc
    if not 1 <= len(encoded) <= 32 or any(byte < 0x20 or byte == 0x7F for byte in encoded):
        raise ValueError("upload display name must be 1-32 printable ASCII characters")
    return encoded

HOST_ID = b"020000000001"
HOST_NAME = configured_host_name()
SYSTEM_VERSION = os.environ.get("DT_SYSTEM_VERSION", "14200007").encode()
METADATA_PATH = os.environ.get("DT_METADATA", "poc/dt-crypto/metadata-125-only137.db")
FALLBACK_ADDRESS = bytes.fromhex("00000000000000000000ffffc0a8006f")
DATA_ADDRESS = FALLBACK_ADDRESS
ADDRESS_PINNED = False
COMMAND_PORT = int(os.environ.get("DT_PORT", "1004"))
DATA_PORT = int(os.environ.get("DT_DATA_PORT", str(COMMAND_PORT + 1)))

def local_ipv4_toward(peer):
    try:
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            probe.connect((peer, 9))
            return probe.getsockname()[0]
        finally:
            probe.close()
    except OSError:
        return ""

def ipv4_mapped(ip):
    try:
        return ipaddress.IPv6Address(f"::ffff:{ip}").packed
    except (ValueError, ipaddress.AddressValueError):
        return None

def packed_address(text):
    addr = ipaddress.ip_address(text)
    if addr.version == 4:
        return ipaddress.IPv6Address(f"::ffff:{addr}").packed
    return addr.packed

def advertise_setting(value):
    if not value:
        return 'auto', None
    if value.strip().lower() == 'global':
        return 'global', None
    return 'pin', packed_address(value)

ACCEPTING = threading.local()

def derive_session(sock, oracle_host, oracle_port, client_value, server_value):
    return derive_with_oracle(oracle_host, oracle_port, client_value, server_value, peer=sock,
                              listener=getattr(ACCEPTING, "listener", None))

LAST_SEARCH = [None, 0.0]
BUSY = threading.Event()
POWER_REQUESTS = {}
DATA_SEEN = set()
AUTO_GLOBAL_AFTER = 2
DATA_REACHED = {"ipv6": None, "answered": None, "connections": 0}

def srch_response():
    return (
        b"HTTP/1.1 200 Ok\n"
        b"host-id:" + HOST_ID + b"\n"
        b"host-request-port:" + str(COMMAND_PORT).encode() + b"\n"
        b"device-discovery-protocol-version:00030010\n"
        b"host-type:PS5\n"
        b"host-name:" + HOST_NAME + b"\n"
        b"system-version:" + SYSTEM_VERSION + b"\n"
    )

def send_past_resets(sock, data, address):
    for _ in range(2):
        try:
            sock.sendto(data, address)
            return
        except ConnectionResetError:
            continue

def advertise(sock, console_ip, after=0.0):
    rounds = 0
    if after > 0:
        until = time.monotonic() + after
        while time.monotonic() < until:
            time.sleep(min(1.0, max(0.0, until - time.monotonic())))
            if LAST_SEARCH[0] and LAST_SEARCH[0][0] == console_ip:
                return
        print(f"[ddp] no search from the PS5 in {after:g} s: announcing Save Garage to {console_ip} "
              f"from {local_ipv4_toward(console_ip) or 'this computer'}", flush=True)
    while True:
        time.sleep(1.0)
        if BUSY.is_set():
            continue
        address, seen = LAST_SEARCH
        try:
            if address and address[0] == console_ip and time.monotonic() - seen < 60:
                send_past_resets(sock, srch_response(), address)
                continue
            rounds += 1
            if rounds % 2:
                continue
            response = srch_response()
            for port in range(49152, 65536):
                send_past_resets(sock, response, (console_ip, port))
                if port % 512 == 0:
                    time.sleep(0.002)
        except OSError as exc:
            if rounds % 30 == 1:
                print(f"[ddp] advertise: {exc}", flush=True)

def announce_delay():
    try:
        return min(600.0, max(0.0, float(os.environ.get("DT_ANNOUNCE_AFTER") or 0)))
    except ValueError:
        return 0.0

SEARCH_SEEN = {"console": 0, "other": 0, "others": set()}
QUIET_MARKS = (30.0, 120.0)
REPORT_TAG = "[ddp] search port"
VIRTUAL_ADAPTERS = ("docker", "br-", "virbr", "veth", "vmnet", "vboxnet", "lxcbr", "lxdbr", "podman", "cni", "tun", "tap",
                    "wg", "tailscale", "zt")
REPORT_ADDRESSES = 8

def listener_report_wanted(platform=None):
    if platform is None:
        return sys.platform.startswith("linux") and not netifs_wanted()
    return platform.startswith("linux")

def interface_ipv4s():
    try:
        if netifs_wanted():
            import netifs
            rows = {name: [a.address for a in items if a.family == socket.AF_INET]
                    for name, items in netifs.addresses().items()}
        else:
            import psutil
            rows = {name: [a.address for a in items if a.family == socket.AF_INET]
                    for name, items in psutil.net_if_addrs().items()}
    except (ImportError, OSError, ValueError):
        return []
    found = [(name, ip) for name, ips in rows.items() for ip in ips if not ip.startswith("127.")]
    return sorted(found, key=lambda row: (row[0].startswith(VIRTUAL_ADAPTERS), row[0], row[1]))

def proc_udp_sockets(port, tables=("/proc/net/udp", "/proc/net/udp6")):
    found = []
    for table in tables:
        try:
            with open(table) as rows:
                next(rows, None)
                for row in rows:
                    cols = row.split()
                    if len(cols) > 9 and int(cols[1].rsplit(":", 1)[1], 16) == port:
                        found.append(int(cols[9]))
        except (OSError, ValueError, IndexError):
            continue
    return found

def socket_owners(inodes, proc="/proc"):
    wanted = {f"socket:[{inode}]": inode for inode in inodes}
    owners = {}
    try:
        pids = [p for p in os.listdir(proc) if p.isdigit()]
    except OSError:
        return owners
    for pid in pids:
        fds = os.path.join(proc, pid, "fd")
        try:
            names = os.listdir(fds)
        except OSError:
            continue
        for fd in names:
            try:
                inode = wanted.get(os.readlink(os.path.join(fds, fd)))
            except OSError:
                continue
            if inode is not None and inode not in owners:
                try:
                    with open(os.path.join(proc, pid, "comm")) as comm:
                        name = comm.read().strip()
                except OSError:
                    name = "?"
                owners[inode] = f"pid {pid} {name}"
    return owners

FIREWALL_PROGRAMS = {"firewalld": "firewalld", "opensnitchd": "OpenSnitch",
                     "portmaster-core": "Portmaster", "portmaster": "Portmaster"}

def firewall_state(ufw_conf="/etc/ufw/ufw.conf", proc="/proc"):
    found = []
    try:
        with open(ufw_conf) as conf:
            if any(line.split("#", 1)[0].strip().replace(" ", "").lower() == "enabled=yes" for line in conf):
                found.append("ufw on")
    except OSError:
        pass
    try:
        pids = [p for p in os.listdir(proc) if p.isdigit()]
    except OSError:
        pids = []
    for pid in pids:
        try:
            with open(os.path.join(proc, pid, "comm")) as comm:
                name = FIREWALL_PROGRAMS.get(comm.read().strip())
        except OSError:
            continue
        if name and f"{name} running" not in found:
            found.append(f"{name} running")
    return ", ".join(found) or "none of ufw, firewalld, OpenSnitch or Portmaster on"

def listener_report(sock, port, address, console_ip, platform=None):
    if not listener_report_wanted(platform):
        return []
    found = interface_ipv4s()
    here = ", ".join(f"{ip} ({name})" for name, ip in found[:REPORT_ADDRESSES]) or "unknown"
    if len(found) > REPORT_ADDRESSES:
        here += f" and {len(found) - REPORT_ADDRESSES} more"
    lines = [f"{REPORT_TAG} UDP {port} open on {address} (every address of this computer); this computer: {here}"]
    if console_ip:
        toward = local_ipv4_toward(console_ip)
        names = [name for name, ip in found if ip == toward]
        lines.append(f"{REPORT_TAG}: the route toward the PS5 at {console_ip} leaves from "
                     + (f"{toward}{f' ({names[0]})' if names else ''}" if toward else "no address (no route)"))
    try:
        mine = os.fstat(sock.fileno()).st_ino
    except (OSError, TypeError, ValueError, AttributeError):
        mine = None
    others = [inode for inode in proc_udp_sockets(port) if inode != mine]
    if others:
        owners = socket_owners(others)
        who = ", ".join(owners.get(inode, "a program of another user") for inode in others)
        lines.append(f"{REPORT_TAG}: {len(others)} more socket{'s' if len(others) != 1 else ''} on UDP {port} "
                     f"on this computer ({who}): the PS5's search can go to it instead")
    wall = firewall_state()
    lines.append(f"{REPORT_TAG}: firewall: {wall}" + ("" if wall.startswith("none of") else
                 f" (it has to let the PS5 in on UDP {port} and TCP {COMMAND_PORT} and {DATA_PORT})"))
    return lines

def note_search(sender, console_ip):
    if not console_ip or sender == console_ip:
        SEARCH_SEEN["console"] += 1
    else:
        SEARCH_SEEN["other"] += 1
        if len(SEARCH_SEEN["others"]) < 8:
            SEARCH_SEEN["others"].add(sender)

def quiet_line(port, console_ip, seconds):
    if SEARCH_SEEN["console"]:
        return None
    who = f"the PS5 at {console_ip}" if console_ip else "any device"
    other = SEARCH_SEEN["other"]
    from_others = (f"{other} datagram{'s' if other != 1 else ''} from other devices "
                   f"({', '.join(sorted(SEARCH_SEEN['others']))})" if other else "nothing from any other device either")
    return f"{REPORT_TAG}: nothing from {who} on UDP {port} in {seconds:g} s; {from_others}"

def search_watch(port, console_ip, marks=QUIET_MARKS, sleep=time.sleep):
    start = time.monotonic()
    for mark in marks:
        sleep(max(0.0, start + mark - time.monotonic()))
        line = quiet_line(port, console_ip, mark)
        if line is None:
            return
        print(line, flush=True)

def discovery_server(port, ipv6=False):
    global DATA_ADDRESS
    family = socket.AF_INET6 if ipv6 else socket.AF_INET
    bind_address = "::" if ipv6 else "0.0.0.0"
    sock = listen_socket(family, socket.SOCK_DGRAM, bind_address, port, "discovery",
                         reuse=sys.platform != "darwin")
    print(f"[ddp] listening on UDP {port}", flush=True)
    watched = os.environ.get("DT_CONSOLE_HOST", "")
    if listener_report_wanted():
        try:
            for line in listener_report(sock, port, bind_address, watched):
                print(line, flush=True)
        except Exception as exc:
            print(f"{REPORT_TAG}: no report ({type(exc).__name__})", flush=True)
        threading.Thread(target=search_watch, args=(port, watched), daemon=True).start()
    console_ip = os.environ.get("DT_CONSOLE_IP", "")
    if console_ip and not ipv6:
        if not ADDRESS_PINNED:
            detected = local_ipv4_toward(console_ip)
            mapped = ipv4_mapped(detected) if detected else None
            if mapped:
                DATA_ADDRESS = mapped
                print(f"[ddp] advertising data address {detected} (route toward {console_ip}), data port {DATA_PORT}",
                      flush=True)
        threading.Thread(target=advertise, args=(sock, console_ip, announce_delay()), daemon=True).start()
    while True:
        try:
            data, address = sock.recvfrom(4096)
        except ConnectionResetError:
            continue
        command = data.split(b" ", 1)[0]
        note_search(address[0], watched)
        print(f"[ddp] {address[0]}: {command.decode(errors='replace')}", flush=True)
        if command not in (b"SRCH", b"LAUNCH4"):
            continue
        if not ADDRESS_PINNED and not ipv6:
            detected = local_ipv4_toward(address[0])
            mapped = ipv4_mapped(detected) if detected else None
            if mapped and mapped != DATA_ADDRESS:
                DATA_ADDRESS = mapped
                print(f"[ddp] advertising data address {detected} (route toward "
                      f"{address[0]}), data port {DATA_PORT}", flush=True)
        if command == b"SRCH":
            response = srch_response()
            LAST_SEARCH[:] = [address, time.monotonic()]
        else:
            response = (
                b"HTTP/1.1 200 Ok\n"
                b"host-id:" + HOST_ID + b"\n"
                b"host-request-port:" + str(COMMAND_PORT).encode() + b"\n"
                b"device-discovery-protocol-version:00030010\n"
                b"host-network:0\n"
                b"host-address:" + DATA_ADDRESS.hex().encode() + b"\n"
            )
        send_past_resets(sock, response, address)

EXTENDED_FLAG = b"\x01\x00\x00\x00"

def wants_extended(body):
    return len(body) == 88 and struct.unpack_from("<I", body, 44)[0] == 3 and body[52:56] == EXTENDED_FLAG

def console_info(hardware, product_code, np_env, version_a, version_b, data_address=None, extended=False):
    body = bytearray(72)
    body[:6] = bytes.fromhex(HOST_ID.decode())
    body[6] = 1
    struct.pack_into("<I", body, 8, hardware)
    struct.pack_into("<I", body, 12, product_code)
    struct.pack_into("<H", body, 16, 1)
    struct.pack_into("<H", body, 18, 1)
    body[20:20 + len(np_env)] = np_env
    struct.pack_into("<I", body, 32, version_a)
    address = data_address if data_address is not None else DATA_ADDRESS
    if len(address) != 16:
        raise ValueError("data address must contain 16 bytes")
    if extended:
        struct.pack_into("<H", body, 16, 0)
        struct.pack_into("<I", body, 40, version_a)
        struct.pack_into("<I", body, 48, 1)
        struct.pack_into("<I", body, 52, version_b)
        body[56:72] = address
    else:
        struct.pack_into("<I", body, 40, 1)
        struct.pack_into("<I", body, 44, version_b)
        body[48:64] = address
    return bytes(body)

def format_data_address(packed):
    try:
        addr = ipaddress.ip_address(bytes(packed))
    except ValueError:
        return packed.hex()
    mapped = getattr(addr, "ipv4_mapped", None)
    if mapped is not None:
        return f"IPv4 {mapped}"
    if addr.is_link_local:
        return f"IPv6 link-local {addr}"
    if addr.version == 6 and addr in LOCAL_ONLY:
        return f"IPv6 local-only {addr}"
    return f"IPv6 {addr}"

def recv_body(sock, key, nonce_prefix, sequence, size):
    body = bytearray()
    while len(body) < size:
        chunk = recv_record(sock, key, nonce_prefix, sequence)
        if not chunk:
            raise ValueError("empty body chunk")
        body.extend(chunk)
        sequence += 1
    return bytes(body), sequence

def send_save_chunks(sock, key, nonce, sequence, file_type, file_id):
    root = Path(os.environ.get("DT_ASSETS", "poc/dt-crypto/extracted"))
    manifest_path = Path(os.environ.get("DT_MANIFEST", str(root_manifest(root))))
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    save = manifest.get(str(file_id), {})
    source_id = int(save.get("source_id", file_id))
    entries = save.get("files", []) if file_type in (2, 3) else []
    assets = []
    for entry in entries:
        path = existing_payload(root, source_id, entry)
        assets.append((entry, path))
    if assets and all(path is not None for _, path in assets):
        for entry, path in assets:
            validate_payload(path, file_id, entry)
        if os.environ.get("DT_UPLOAD_KIND") == "other":
            sync_other_metadata(os.environ.get("DT_METADATA", METADATA_PATH), file_id, manifest)
        else:
            sync_upload_metadata(os.environ.get("DT_METADATA", METADATA_PATH), file_id, manifest)
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
        for entry, path in assets:
            print(f"[data] GFP5 id={file_id} type={file_type} path={entry['path']} size={entry['size']}", flush=True)
            send_record(sock, key, nonce, sequence, bytes.fromhex(entry["header"]))
            sequence += 1
            if file_type == 2:
                sent = 0
                try:
                    with path.open("rb") as stream:
                        while chunk := stream.read(0x200000):
                            send_record(sock, key, nonce, sequence, chunk)
                            sequence += 1
                            sent += len(chunk)
                            print(f"[data] GFP5 chunk id={file_id} offset={sent} bytes={len(chunk)}", flush=True)
                    print(f"[data] GFP5 file complete id={file_id} bytes={sent} path={entry['path']}", flush=True)
                except Exception as exc:
                    print(f"[data] GFP5 stream error id={file_id} offset={sent} error={exc}", flush=True)
                    raise
        final_header = bytes.fromhex(save["final_header"])
    else:
        print(f"[data] GFP5 id={file_id} type={file_type} noent", flush=True)
        final_header = bytearray(1304)
        struct.pack_into("<I", final_header, 0, 0x35504647)
        struct.pack_into("<I", final_header, 4, file_id)
        final_header[274] = 1
        final_header = bytes(final_header)
    send_record(sock, key, nonce, sequence, final_header)
    print(f"[data] GFP5 final header id={file_id} bytes={len(final_header)}", flush=True)
    return sequence + 1

DOWNLOADED_REGISTRY = {(key, value_type) for key, value_type, _ in ACCOUNT_REGISTRY}

def downloaded_registry_value(user_id, key):
    path = Path(os.environ.get("DT_USER_REGISTRY") or
                user_registry_file(Path(os.environ.get("DT_ASSETS", "poc/dt-crypto/extracted"))))
    try:
        return bytes.fromhex(json.loads(path.read_text())[f"{user_id:08x}"][f"{key:#x}"])
    except (OSError, ValueError, KeyError, TypeError):
        return b""

def user_registry_value(body, sub):
    user_id, key, value_type, _, size = struct.unpack("<IIIIQ", body)
    value = b""
    if key == 0x101 and value_type == 1:
        with closing(sqlite3.connect(METADATA_PATH)) as db:
            row = db.execute("SELECT login_id FROM user_info_tbl WHERE user_id = ?", (user_id,)).fetchone()
        if row and row[0]:
            value = row[0].encode() + b"\0"
    elif (key, value_type) in DOWNLOADED_REGISTRY:
        value = downloaded_registry_value(user_id, key)
        if value:
            print(f"[data] registry value for user={user_id:#x} key={key:#x} type={value_type} from the download",
                  flush=True)
    if not value:
        print(f"[data] no registry value for user={user_id:#x} key={key:#x} type={value_type}", flush=True)
        print(f"[compat] no registry value cmd=0xb5 sub={sub} key={key:#x} type={value_type} size={size}", flush=True)
    return value[:size].ljust(size, b"\0")

def cache_pairing_prefix(body):
    destination = os.environ.get("DT_PAIRING_PREFIX")
    if not destination:
        return
    if len(body) != 88:
        raise ValueError("cannot cache a pairing prefix from a malformed power request")
    expected_host = os.environ.get("DT_EXPECTED_HOST_ID", "").lower()
    observed_host = body[32:38].hex()
    if observed_host != expected_host:
        raise ValueError("power request console ID does not match the selected console")
    save_prefix(bytes(body[:32]), destination)
    print("[pairing] cached console approval for future metadata downloads", flush=True)

def netifs_wanted():
    return os.environ.get("SAVEGARAGE_NETIFS") == "1" or sys.platform in ("android", "ios")

def adapter_addresses():
    if netifs_wanted():
        try:
            import netifs
            return {name: [a.address for a in rows] for name, rows in netifs.addresses().items()}
        except (ImportError, OSError):
            pass
    try:
        import psutil
    except (ImportError, OSError):
        if sys.platform != "win32":
            raise ValueError("no IPv6 data channel: the psutil package is missing (pip install -r requirements.txt)")
    else:
        return {name: [a.address for a in rows if a.family in (socket.AF_INET, socket.AF_INET6)]
                for name, rows in psutil.net_if_addrs().items()}

    shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    query = ("[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); "
             "$rows=@(Get-NetIPAddress -ErrorAction Stop | Select-Object InterfaceAlias,IPAddress); "
             "ConvertTo-Json -InputObject $rows -Compress")
    try:
        result = subprocess.run([str(shell), "-NoProfile", "-NonInteractive", "-Command", query],
                                capture_output=True, encoding="utf-8", errors="replace", check=True, timeout=12,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        addresses = {}
        for row in json.loads(result.stdout):
            addresses.setdefault(row["InterfaceAlias"], []).append(row["IPAddress"])
        return addresses
    except (OSError, subprocess.SubprocessError, KeyError, TypeError, ValueError) as exc:
        raise ValueError("could not read Windows network adapters") from exc

def local_link_local(sock, retry=0):
    local = ipaddress.ip_address(sock.getsockname()[0].split("%")[0])
    local = getattr(local, "ipv4_mapped", None) or local
    adapter = None
    for name, addresses in adapter_addresses().items():
        ips = [ipaddress.ip_address(address.split("%")[0]) for address in addresses]
        if local not in ips:
            continue
        adapter = name
        matches = sorted({a for a in ips if a.version == 6 and a.is_link_local}, key=int)
        if matches:
            return matches[retry % len(matches)].packed
        break
    raise LocalIPv6Unavailable(adapter)

def select_link_local(sock, attempts, retry=None):
    peer = (sock.getsockname()[0], sock.getpeername()[0])
    if retry is not None:
        attempts[peer] = retry
    return local_link_local(sock, attempts.get(peer, 0))

def local_global_ipv6(sock):
    try:
        peer = ipaddress.ip_address(sock.getpeername()[0].split("%")[0])
    except (ValueError, OSError):
        peer = None
    adapter, routable = adapter_global_ipv6(sock)
    if peer is not None and peer.version == 6:
        same_prefix = [a for a in routable if (int(a) >> 64) == (int(peer) >> 64)]
        if same_prefix:
            return same_prefix[0].packed
    if routable:
        return routable[0].packed
    raise LocalIPv6Unavailable(adapter)

GLOBAL_UNICAST = ipaddress.ip_network("2000::/3")
LOCAL_ONLY = ipaddress.ip_network("fc00::/7")

def is_global_ipv6(addr):
    return addr.version == 6 and addr in GLOBAL_UNICAST

def adapter_global_ipv6(sock):
    local = ipaddress.ip_address(sock.getsockname()[0].split("%")[0])
    local = getattr(local, "ipv4_mapped", None) or local
    for name, addresses in adapter_addresses().items():
        ips = [ipaddress.ip_address(address.split("%")[0]) for address in addresses]
        if local not in ips:
            continue
        return name, sorted({a for a in ips if is_global_ipv6(a)}, key=int)
    return None, []

def note_no_global_ipv6(sock):
    try:
        adapter, routable = adapter_global_ipv6(sock)
    except (ValueError, OSError):
        return False
    if adapter is None or routable:
        return False
    print("[compat] this computer has no global IPv6 address on the adapter facing the PS5, only link-local", flush=True)
    return True

def should_advertise_global(peer_ip):
    if os.environ.get("DT_ADVERTISE", "").lower() == "global":
        return True, "DT_ADVERTISE=global"
    if (os.environ.get("DT_NO_AUTO_GLOBAL") != "1" and not DATA_SEEN
            and POWER_REQUESTS.get(peer_ip, 0) >= AUTO_GLOBAL_AFTER):
        return True, "the console hasn't opened the data connection after %d tries" % POWER_REQUESTS.get(peer_ip, 0)
    return False, None

def legacy_data_address(sock):
    if ADDRESS_PINNED or DATA_ADDRESS != FALLBACK_ADDRESS:
        return DATA_ADDRESS
    try:
        peer = ipaddress.ip_address(sock.getpeername()[0].split("%")[0])
        peer = getattr(peer, "ipv4_mapped", None) or peer
    except (OSError, ValueError, TypeError, AttributeError, IndexError):
        peer = None
    detected = local_ipv4_toward(str(peer)) if peer is not None and peer.version == 4 else ""
    if not detected:
        try:
            own = ipaddress.ip_address(sock.getsockname()[0].split("%")[0])
            own = getattr(own, "ipv4_mapped", None) or own
            detected = str(own) if own.version == 4 and not own.is_unspecified else ""
        except (OSError, ValueError, TypeError, AttributeError, IndexError):
            detected = ""
    mapped = ipv4_mapped(detected) if detected else None
    if mapped:
        print(f"[ddp] no search heard: advertising data address {detected} (route toward {peer}), data port {DATA_PORT}",
              flush=True)
        return mapped
    print("[ddp] no search heard and no IPv4 route toward the console: advertising the placeholder data address",
          flush=True)
    return DATA_ADDRESS

def ipv4_switch_holds(sock):
    if ADDRESS_PINNED:
        return True
    if DATA_REACHED["ipv6"] is None:
        try:
            try:
                local_link_local(sock)
            except LocalIPv6Unavailable:
                routable = adapter_global_ipv6(sock)[1]
                if not (routable and should_advertise_global(sock.getpeername()[0])[0]):
                    print("[compat] send over ipv4 is on and the PS5 asked over IPv6, but this computer has no IPv6 "
                          "address on the adapter facing the PS5: the legacy console info", flush=True)
                    return True
        except (ValueError, OSError):
            print("[compat] send over ipv4 is on and the PS5 asked over IPv6, and this computer's network adapters "
                  "couldn't be read: the legacy console info", flush=True)
            return True
    print("[compat] send over ipv4 is on, but the PS5 asked over IPv6: the newer console info, as with the switch off",
          flush=True)
    return False

def serve_command(sock, oracle_host, oracle_port, prepare_ipv6=None, address_attempts=None):
    if address_attempts is None:
        address_attempts = {}
    server_value = os.urandom(16)
    sock.sendall(server_value + bytes(48))
    client_value = recv_exact(sock, 64)[:16]
    recv_key, send_key, recv_nonce, send_nonce = derive_session(
        sock, oracle_host, oracle_port, client_value, server_value
    )
    COMMAND_STATE.update(sock=sock, key=send_key, nonce=send_nonce, active=True, sequence=0)
    completion = recv_record(sock, recv_key, recv_nonce, 0)
    print(f"[ae] completion: {completion.hex()}", flush=True)
    recv_sequence = 1
    send_sequence = 0
    while True:
        header = recv_record(sock, recv_key, recv_nonce, recv_sequence)
        recv_sequence += 1
        cmd, sub, version, flags, size = struct.unpack("<BBHIQ", header)
        COMMAND_STATE["sub"] = sub
        v6_answer = None
        print(f"[cmd] {cmd:#x} sub={sub} version={version:#x} body={size}", flush=True)
        body = b""
        if size and not (cmd == 0x92 and size == 4000000):
            body = recv_record(sock, recv_key, recv_nonce, recv_sequence)
            recv_sequence += 1
            print(f"[cmd] body: {body.hex()}", flush=True)
        if cmd in (0x91, 0x93):
            if len(body) != 88:
                raise ValueError("invalid power request length")
            hardware = struct.unpack_from("<I", body, 44)[0]
            product_code = struct.unpack_from("<I", body, 48)[0]
            version_a = struct.unpack_from("<I", body, 76)[0]
            version_b = struct.unpack_from("<I", body, 84)[0]
            extended = wants_extended(body)
            forced = extended and os.environ.get("DT_FORCE_LEGACY") == "1"
            if forced and os.environ.get("DT_V6_FIRST") == "1":
                forced = ipv4_switch_holds(sock)
            pinned_ipv4 = extended and not forced and ADDRESS_PINNED and address_kind(DATA_ADDRESS) == "IPv4"
            fallback = extended and not forced and not pinned_ipv4 and V4_FALLBACK["on"]
            if forced or pinned_ipv4 or fallback:
                extended = False
            if extended:
                peer_ip = sock.getpeername()[0]
                if cmd in (0x91, 0x93):
                    POWER_REQUESTS[peer_ip] = POWER_REQUESTS.get(peer_ip, 0) + 1
                want_global, why = should_advertise_global(peer_ip)
                reached = DATA_REACHED["ipv6"]
                if ADDRESS_PINNED:
                    address = DATA_ADDRESS
                    print("[compat] advertising the pinned IPv6 data address on the newer console info", flush=True)
                elif reached is not None:
                    address = reached
                    print("[compat] advertising the IPv6 data address the PS5's last data connection reached (%s)"
                          % address_kind(address), flush=True)
                elif want_global:
                    try:
                        address = local_global_ipv6(sock)
                        print("[compat] advertising a global IPv6 data address (%s)" % why, flush=True)
                    except LocalIPv6Unavailable:
                        address = select_link_local(sock, address_attempts, sub if cmd == 0x91 else None)
                        print("[compat] wanted a global IPv6 data address but found none; using link-local", flush=True)
                else:
                    address = select_link_local(sock, address_attempts, sub if cmd == 0x91 else None)
                    note_no_global_ipv6(sock)
                if prepare_ipv6 is None:
                    raise ValueError("IPv6 data listener was not configured")
                prepare_ipv6()
                print("[compat] the PS5 asked for the newer console info: IPv6 data, oracle keys", flush=True)
                watch_data_connection(address)
            else:
                if fallback:
                    address = control_ipv4(sock) or V4_FALLBACK["address"] or legacy_data_address(sock)
                    print("[compat] IPv4 fallback: the PS5 asked for the newer console info and gets the legacy one, so "
                          "its data comes over IPv4", flush=True)
                else:
                    address = legacy_data_address(sock)
                if pinned_ipv4:
                    print("[compat] pinned IPv4 data address: the PS5 asked for the newer console info and gets the "
                          "legacy one, so its data comes over IPv4 (as Send over IPv4)", flush=True)
                elif not fallback:
                    print("[compat] IPv4 send-back: the PS5 asked for the newer console info and gets the legacy one"
                          if forced else "[compat] legacy console info and data listener", flush=True)
            response_body = console_info(hardware, product_code, body[56:73], version_a, version_b, address, extended)
            v6_answer = address if extended else None
            print(f"[compat] console info advertises data address {format_data_address(address)} port {DATA_PORT}", flush=True)
            if os.environ.get("DT_LOG_CONSOLE_INFO") == "1":
                print(f"[compat] console info bytes (72, echoes the console's own ids; no account or save data): "
                      f"{response_body.hex()}", flush=True)
            result = 0
            if cmd == 0x91:
                cache_pairing_prefix(body)
                waiting = struct.pack("<BBHIQ", cmd, sub, version, 33, 0)
                send_command_record(sock, send_key, send_nonce, send_sequence, waiting)
                send_sequence += 1
                POWER_EVENT.clear()
                print("[power] type 'power' to simulate the source console power button", flush=True)
                if os.environ.get("DT_AUTO_POWER") == "1":
                    def signal_power():
                        POWER_EVENT.set()
                        print("[dt] power-button simulation signalled", flush=True)
                    threading.Timer(1.0, signal_power).start()
                if not POWER_EVENT.wait(310):
                    raise TimeoutError("power-button simulation timed out")
        elif cmd == 0x92:
            response_body = body
            result = 0
        elif cmd == 0xA1:
            response_body = b""
            result = 0
        elif cmd == 0x94:
            response_body = b""
            result = 0
        elif cmd in CONSOLE_SETTINGS_REQUESTS:
            refuse_console_settings("control", cmd, sub, body)
            break
        elif cmd in (0xB0, 0xB1, 0xB3):
            response_body = b""
            result = 0
        else:
            response_body = b""
            result = 2
            print(f"[compat] unsupported control request cmd={cmd:#04x} sub={sub} size={size}", flush=True)
        response = struct.pack("<BBHIQ", cmd, sub, version, result, len(response_body))
        print(f"[cmd] response cmd={cmd:#x} result={result} body={len(response_body)} seq={send_sequence}", flush=True)
        send_command_record(sock, send_key, send_nonce, send_sequence, response)
        send_sequence += 1
        for offset in range(0, len(response_body), 0x200000):
            print(f"[cmd] response body offset={offset} seq={send_sequence}", flush=True)
            send_command_record(sock, send_key, send_nonce, send_sequence, response_body[offset:offset + 0x200000])
            send_sequence += 1
        if cmd == 0xA1:
            send_command_record(sock, send_key, send_nonce, send_sequence, struct.pack("<I", 1000))
            send_sequence += 1
        print(f"[cmd] response complete cmd={cmd:#x}", flush=True)
        if v6_answer is not None:
            arm_v4_fallback(sock, v6_answer)
        if cmd == 0x92:
            break
        if cmd not in (0x91, 0x93, 0xA1, 0xB3):
            break
    COMMAND_STATE["active"] = False

def address_kind(packed):
    try:
        addr = ipaddress.ip_address(bytes(packed))
    except ValueError:
        return "unknown"
    if getattr(addr, "ipv4_mapped", None) is not None:
        return "IPv4"
    if addr.is_link_local:
        return "link-local"
    return "local-only" if addr in LOCAL_ONLY else "global"

def note_data_reached(local):
    try:
        addr = ipaddress.ip_address(str(local).split("%")[0])
    except ValueError:
        return None
    if addr.version != 6 or addr.ipv4_mapped is not None:
        return None
    DATA_REACHED["ipv6"] = addr.packed
    return addr.packed

DATA_WATCH_SECONDS = 30
V4_FALLBACK_SECONDS = float(os.environ.get("DT_V4_FALLBACK_SECONDS") or 20)
V4_FALLBACK = {"on": False, "since": None, "address": None}

def control_ipv4(sock):
    try:
        peer = ipaddress.ip_address(str(sock.getpeername()[0]).split("%")[0])
        own = ipaddress.ip_address(str(sock.getsockname()[0]).split("%")[0])
    except (OSError, ValueError, IndexError, TypeError):
        return None
    peer = getattr(peer, "ipv4_mapped", None) or peer
    own = getattr(own, "ipv4_mapped", None) or own
    if peer.version != 4 or own.version != 4 or own.is_unspecified or own.is_loopback and not peer.is_loopback:
        return None
    return ipv4_mapped(str(own))

def arm_v4_fallback(sock, address, seconds=None):
    if V4_FALLBACK["on"] or ADDRESS_PINNED or os.environ.get("DT_NO_V4_FALLBACK") == "1":
        return None
    now = time.monotonic()
    if V4_FALLBACK["since"] is None:
        V4_FALLBACK["since"] = now
    stamp = V4_FALLBACK["since"]
    wait = seconds if seconds is not None else V4_FALLBACK_SECONDS
    timer = threading.Timer(max(0.0, stamp + wait - now), v4_fallback_due, args=(sock, address, stamp, wait))
    timer.daemon = True
    timer.start()
    return timer

def v4_fallback_due(sock, address, stamp, seconds):
    if V4_FALLBACK["on"] or V4_FALLBACK["since"] != stamp:
        return
    ipv4 = control_ipv4(sock)
    event = {"issue": "ipv6_stall", "advertised": address_kind(address), "seconds": int(seconds),
             "to": "ipv4" if ipv4 else None}
    if ipv4 is None:
        V4_FALLBACK["since"] = None
        print("[fallback] " + json.dumps(event), flush=True)
        print(f"[compat] no data connection {int(seconds)} s after the IPv6 answer, and the PS5 did not reach this PC "
              "over IPv4, so there is no IPv4 data address to switch to", flush=True)
        return
    V4_FALLBACK.update(on=True, address=ipv4, since=None)
    print("[fallback] " + json.dumps(event), flush=True)
    print(f"[compat] no data connection {int(seconds)} s after the IPv6 answer: this try ends, and the next answer "
          "gives this PC's IPv4 data address", flush=True)
    try:
        sock.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass

def watch_data_connection(address, seconds=None):
    count = DATA_REACHED["connections"]
    stamp = time.monotonic()
    DATA_REACHED["answered"] = stamp
    reached = DATA_REACHED["ipv6"]

    def check():
        if DATA_REACHED["connections"] != count or DATA_REACHED["answered"] != stamp:
            return
        listener = DATA_REACHED.get("listener")
        state = "open" if listener is not None and listener.fileno() != -1 else "not open"
        same = ("no earlier data connection" if reached is None else
                "the address the last data connection reached" if reached == address else
                "not the address the last data connection reached")
        print(f"[compat] no data connection {seconds or DATA_WATCH_SECONDS} s after the answer: it advertised a "
              f"{address_kind(address)} IPv6 address ({same}), port {DATA_PORT}; IPv6 data listener {state}; "
              f"{DATA_REACHED['connections']} data connections so far", flush=True)

    timer = threading.Timer(seconds or DATA_WATCH_SECONDS, check)
    timer.daemon = True
    timer.start()
    return timer

CONSOLE_SETTINGS_REQUESTS = (0xB4,)
CONNECTIONS = {"data": None}

def refuse_console_settings(channel, cmd, sub, body, files=0):
    key = struct.unpack_from("<I", body)[0] if len(body) >= 4 else None
    event = {"issue": "console_settings_ticked", "channel": channel, "cmd": f"{cmd:#04x}", "files": int(files)}
    print("[refused] " + json.dumps(event), flush=True)
    print(f"[compat] the PS5 asked for a console setting (cmd={cmd:#04x} sub={sub}"
          f"{'' if key is None else f' key={key:#x}'} on the {channel} connection): Console Settings is ticked in Data "
          "Transfer. Save Garage never sends console settings, so it sent nothing for it and ends this transfer",
          flush=True)
    other = CONNECTIONS.get("data") if channel == "control" else (
        COMMAND_STATE.get("sock") if COMMAND_STATE.get("active") else None)
    if other is not None:
        try:
            other.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass

def data_server(listener, oracle_host, oracle_port):
    ACCEPTING.listener = listener
    while True:
        try:
            client, address = listener.accept()
        except OSError:
            if listener.fileno() == -1:
                break
            raise
        DATA_SEEN.add(address[0])
        DATA_REACHED["connections"] += 1
        V4_FALLBACK["since"] = None
        try:
            reached = note_data_reached(client.getsockname()[0])
        except OSError:
            reached = None
        print(f"[data] connection from {address}", flush=True)
        if reached is not None:
            print(f"[compat] the data connection reached this PC's {address_kind(reached)} IPv6 address", flush=True)
        with client:
            CONNECTIONS["data"] = client
            try:
                serve_data(client, oracle_host, oracle_port)
            except Exception as exc:
                print(f"[data] connection ended: {type(exc).__name__}: {exc}", flush=True)
            finally:
                if CONNECTIONS["data"] is client:
                    CONNECTIONS["data"] = None

def echo_body(client, recv_key, recv_nonce, sequence, send_key, send_nonce, send_sequence, size, flags=0):
    started = time.monotonic()
    got = records = 0
    first = None
    print(f"[data] echo request: {size} bytes, flags={flags:#x}", flush=True)
    try:
        while got < size:
            chunk = recv_record(client, recv_key, recv_nonce, sequence)
            sequence += 1
            if first is None:
                first = time.monotonic() - started
            records += 1
            got += len(chunk)
            print(f"[data] echo record {records}: {len(chunk)} bytes", flush=True)
            send_record(client, send_key, send_nonce, send_sequence, chunk)
            send_sequence += 1
    except Exception as exc:
        when = "nothing came" if first is None else f"the first after {first:.1f} s"
        print(f"[data] echo stopped: {got} of {size} bytes in {records} records ({when}), after "
              f"{time.monotonic() - started:.1f} s: {type(exc).__name__}", flush=True)
        raise
    print(f"[data] echo done: {got} bytes in {records} records, after {time.monotonic() - started:.1f} s", flush=True)
    return sequence, send_sequence

def serve_data(client, oracle_host, oracle_port):
    client.settimeout(310)
    client_value = recv_exact(client, 64)[:16]
    server_value = os.urandom(16)
    client.sendall(server_value + bytes(48))
    recv_key, send_key, recv_nonce, send_nonce = derive_session(
        client, oracle_host, oracle_port, client_value, server_value
    )
    completion = recv_record(client, recv_key, recv_nonce, 0)
    print(f"[data] completion: {completion.hex()}", flush=True)
    sequence = 1
    send_sequence = 0
    files_sent = 0
    while True:
        try:
            header = recv_record(client, recv_key, recv_nonce, sequence)
        except EOFError as exc:
            print(f"[data] session ended: {exc}", flush=True)
            break
        sequence += 1
        cmd, sub, version, flags, size = struct.unpack("<BBHIQ", header)
        print(f"[data] cmd={cmd:#x} sub={sub} version={version:#x} body={size}", flush=True)
        if cmd == 0x92:
            response = struct.pack("<BBHIQ", cmd, sub, version, 0, size)
            send_record(client, send_key, send_nonce, send_sequence, response)
            send_sequence += 1
            echo_body(client, recv_key, recv_nonce, sequence, send_key, send_nonce, send_sequence, size, flags)
            break
        body = b""
        if size and cmd != 0x92:
            body, sequence = recv_body(client, recv_key, recv_nonce, sequence, size)
            print(f"[data] body ({len(body)} bytes): {body.hex()}", flush=True)
        if cmd == 0xA0:
            for result in (0x23, 0x23, 0x23, 0x23, 0x23, 0x23, 0):
                response = struct.pack("<BBHIQ", cmd, sub, version, result, 0)
                send_record(client, send_key, send_nonce, send_sequence, response)
                send_sequence += 1
        elif cmd == 0xB2:
            file_type = struct.unpack_from("<I", body, 0)[0]
            if file_type == 1:
                metadata = Path(METADATA_PATH).read_bytes()
                response = struct.pack("<BBHIQ", cmd, sub, version, 0, len(metadata))
                send_record(client, send_key, send_nonce, send_sequence, response)
                send_sequence += 1
                for offset in range(0, len(metadata), 0x200000):
                    send_record(client, send_key, send_nonce, send_sequence, metadata[offset:offset + 0x200000])
                    send_sequence += 1
            else:
                response = struct.pack("<BBHIQ", cmd, sub, version, 0, 0)
                send_record(client, send_key, send_nonce, send_sequence, response)
                send_sequence += 1
                file_id = struct.unpack_from("<I", body, 4)[0]
                send_sequence = send_save_chunks(
                    client, send_key, send_nonce, send_sequence, file_type, file_id
                )
                if file_type == 2:
                    files_sent += 1
        elif cmd == 0x92:
            response = struct.pack("<BBHIQ", cmd, sub, version, 0, len(body))
            send_record(client, send_key, send_nonce, send_sequence, response)
            send_sequence += 1
            for offset in range(0, len(body), 0x200000):
                send_record(client, send_key, send_nonce, send_sequence, body[offset:offset + 0x200000])
                send_sequence += 1
            break
        elif cmd in CONSOLE_SETTINGS_REQUESTS:
            refuse_console_settings("data", cmd, sub, body, files_sent)
            break
        elif cmd == 0xB5:
            value = user_registry_value(body, sub)
            response = struct.pack("<BBHIQ", cmd, sub, version, 0, 0)
            send_record(client, send_key, send_nonce, send_sequence, response)
            send_sequence += 1
            descriptor = struct.pack("<I", 0x35525547) + body[:12] + body[16:]
            send_record(client, send_key, send_nonce, send_sequence, descriptor)
            send_sequence += 1
            send_record(client, send_key, send_nonce, send_sequence, value)
            send_sequence += 1
        elif cmd in (0xB1, 0xB3):
            response = struct.pack("<BBHIQ", cmd, sub, version, 0, 0)
            send_record(client, send_key, send_nonce, send_sequence, response)
            send_sequence += 1
            if cmd == 0xB3:
                break
        else:
            print(f"[compat] unsupported data request cmd={cmd:#04x} sub={sub} size={size}", flush=True)
            break

def open_data_listener(family, bind_address, args):
    listener = listen_socket(family, socket.SOCK_STREAM, bind_address, DATA_PORT, "data",
                             ipv6_only=family == socket.AF_INET6)
    threading.Thread(target=data_server, args=(listener, args.oracle_host, args.oracle_port), daemon=True).start()
    return listener

def main():
    global DATA_ADDRESS, ADDRESS_PINNED, COMMAND_PORT, DATA_PORT, SYSTEM_VERSION
    parser = argparse.ArgumentParser(description="Local PS5 Data Transfer source emulator")
    parser.add_argument("--oracle-host", default=os.environ.get("DT_ORACLE_HOST", "127.0.0.1"))
    parser.add_argument("--oracle-port", type=int,
                        default=int(os.environ.get("DT_ORACLE_PORT", "9022")))
    parser.add_argument("--discovery-port", type=int, default=int(os.environ.get("DT_DISCOVERY_PORT", "1006")))
    parser.add_argument("--port", type=int, default=COMMAND_PORT)
    parser.add_argument("--data-port", type=int, default=DATA_PORT)
    parser.add_argument("--ipv6", action="store_true", help="use IPv6 for discovery and command connections; both channels use the oracle")
    parser.add_argument("--advertise-address", default=os.environ.get("DT_ADVERTISE"),
                        help="PC address to advertise for data connections (IPv4 or IPv6). "
                             "Default: detect the interface the console reaches us on")
    parser.add_argument("--system-version", default=os.environ.get("DT_SYSTEM_VERSION"),
                        help="system-version to advertise over DDP (default 14200007)")
    args = parser.parse_args()
    COMMAND_PORT = args.port
    DATA_PORT = args.data_port
    if args.system_version:
        SYSTEM_VERSION = str(args.system_version).encode()
    if args.ipv6 and not args.advertise_address:
        parser.error("--ipv6 requires --advertise-address")
    if args.advertise_address:
        try:
            mode, pinned = advertise_setting(args.advertise_address)
        except ValueError as exc:
            parser.error(f"--advertise-address is not a valid IP address: {exc}")
        if mode == 'global':
            os.environ["DT_ADVERTISE"] = "global"
            print("[compat] DT_ADVERTISE=global: advertising a global IPv6 data address for send-back", flush=True)
        else:
            DATA_ADDRESS = pinned
            ADDRESS_PINNED = True
            print(f"[ddp] advertising the pinned data address {args.advertise_address}", flush=True)
    print(f"[oracle] deriving command and data keys via {args.oracle_host}:{args.oracle_port}", flush=True)
    family = socket.AF_INET6 if args.ipv6 else socket.AF_INET
    bind_address = "::" if args.ipv6 else "0.0.0.0"
    log_path = os.environ.get("DT_LOG", "dt.txt")
    try:
        sys.stdout = Tee(log_path)
    except OSError as exc:
        setup_failed("open", exc, "log", path=os.path.abspath(log_path))
        raise
    sys.stderr = sys.stdout
    threading.Thread(target=interactive_console, daemon=True).start()

    data_listener = None
    if sys.platform != "darwin":
        data_listener = open_data_listener(family, bind_address, args)
    ipv6_listener = data_listener if args.ipv6 else None

    def prepare_ipv6():
        nonlocal ipv6_listener
        if ipv6_listener is None:
            ipv6_listener = open_data_listener(socket.AF_INET6, "::", args)
            print("[compat] IPv6 data listener ready", flush=True)
        DATA_REACHED["listener"] = ipv6_listener

    listener = listen_socket(family, socket.SOCK_STREAM, bind_address, args.port, "command")
    threading.Thread(target=discovery_server, args=(args.discovery_port, args.ipv6), daemon=True).start()
    print(f"[tcp] source listening on {args.port}; select {HOST_NAME.decode()} on the PS5", flush=True)
    address_attempts = {}
    ACCEPTING.listener = listener
    while True:
        client, address = listener.accept()
        print(f"[tcp] connection from {address}", flush=True)
        if data_listener is None:
            data_listener = open_data_listener(family, bind_address, args)
            if args.ipv6:
                ipv6_listener = data_listener
        BUSY.set()
        with client:
            client.settimeout(310)
            try:
                serve_command(client, args.oracle_host, args.oracle_port, prepare_ipv6, address_attempts)
            except LocalIPv6Unavailable as exc:
                print("[network] " + json.dumps({"issue": "local_ipv6", "adapter": exc.adapter}), flush=True)
            except (EOFError, OSError, ValueError) as exc:
                print(f"[cmd] session ended: {exc}", flush=True)
        BUSY.clear()
        print(f"[tcp] waiting for the next command connection on {args.port}", flush=True)

if __name__ == "__main__":
    main()
