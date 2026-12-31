# vendor/poc

PS5 Data Transfer code (discovery, pairing, download and upload) from
[GarlicTransfer](https://github.com/earthonion/GarlicTransfer) v0.3.7 by earthonion, licensed under GPL-3.0.

The files were modified for Save Garage by NotHGM and its contributors in November and December 2026:

- `dt_pair.py`: the listener address on macOS, the name of the pairing source, and longer waits for keys.
- `dt_source.py`: announcement to a known console, console information with IPv6 data addresses, handling of
  unsupported requests, user registry values, and additional log lines.
- `dt_backend.py`: reuse of an earlier download, user registry values, and repeated attempts to open the data channel.
- `dt_download.py`: reading of user registry values.
- `dt_ppr_client.py`: a configurable wait for keys that ends when the console closes the connection.

`dt_export_zip.py`, `dt_ftp_server.py`, `dt_save_editor.py`, `local_worker` and `ncdt_oracle` are not included.
