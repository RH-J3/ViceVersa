# Vice Versa guide

[Before starting](#before-starting) · [PS5](#ps5) · [Xbox Series X|S](#xbox-series-xs) · [Editing](#editing) ·
[Restoring a save](#restoring-a-save) · [Privacy](#privacy) · [Troubleshooting](#troubleshooting) · [Linux](#linux)

## Before starting

- A Windows 10 or 11 PC, a Mac or a Linux computer with an internet connection.
- **PS5:** the computer and the console on the same home network, and a free
  [GarlicSaves](https://garlicsaves.com) account.
- **Xbox:** a Windows PC with the Xbox app, signed in with the account that plays the game. A Mac can download and edit
  an Xbox save but not send it back.
- A manual save in the game. The Autosave is overwritten as soon as the game saves again.

## PS5

1. **Connect.** Select **Find my PS5** or enter the console's IP address.
2. **Sign in.** Select **Sign in to GarlicSaves**, open the address shown, and enter the code. This is required once per
   computer.
3. **Pair.** Select **Start pairing**. On the PS5, open Settings > System > System Software > Data Transfer and select
   **Save Garage Pairing**. The PS5 reports that it cannot transfer data; the pairing is complete. This is required once
   per console.
4. **Download.** Save the game, return to the PS5 home screen and select **Download save**. When the app asks for it,
   hold the power button of the PS5 for about one second. The console restarts into transfer mode and restarts again at
   the end.
5. **Edit.** Open a save, make the changes and select **Save edits**.
6. **Send back.** Follow the steps on the page. The app prepares the save first and then asks for the save on the
   console to be deleted. On the PS5, open Data Transfer, select **Save Garage** and choose **Start Transfer**. Do not
   press the power button during this step.

## Xbox Series X|S

The transfer is experimental. The steps below are for Windows. On a Mac, Vice Versa can download and edit an Xbox save;
sending it back requires Windows.

1. Save the game, close it on the console and wait for the cloud sync to finish.
2. On the Connect step, choose **Xbox Series X|S**, then select **Check Xbox account** and **Use this account**.
3. Select **Download saves**.
4. Edit the save and select **Send to Xbox**. The app downloads a new backup, replaces only the edited saves and checks
   the result.
5. **Restore backup** returns the saves from before the transfer.

The game must be closed on the console before a save is sent.

## Editing

- Change a small number of values first and check that the save loads.
- *Experimental* marks a feature that is not confirmed on every console. Use it on a spare save.
- **Copy to other saves** applies the same edits to other saves.
- **Check my save** lists values known to cause problems and offers a fix.

## Restoring a save

Every download is backed up before it is changed. **Put the originals back** on the Send back step prepares the original
save for the console. Backups are stored on the computer:

| System | Folder |
| --- | --- |
| Windows | `%LOCALAPPDATA%\SaveGarage` |
| macOS | `~/Library/Application Support/SaveGarage` |
| Linux | `~/.local/share/SaveGarage` |

## Privacy

- The editor runs on the computer and is available only to that computer by default.
- A PS5 save is encrypted for its console. It is sent to GarlicSaves for decryption and encryption, together with the
  account ID stored in the save. A backup service can be used when GarlicSaves is unavailable; it can be turned off on
  the Sign in step.
- An Xbox save is exchanged only with Microsoft's cloud storage, through the Xbox app.
- 3D models are downloaded when a 3D view needs them. The request contains no information about the player or the save.
- PlayStation and Microsoft passwords are never requested.

## Troubleshooting

| Problem | Solution |
| --- | --- |
| The PS5 does not list the app | Use the same home network for both devices, not a guest network. Allow TCP ports 1004 and 1005 and UDP port 1006 in the firewall. |
| CE-112025-1 during pairing | Select **Start pairing** first, then open Data Transfer on the PS5 within five minutes. |
| CE-120064-3, or nothing to transfer | A GTA VI save is still on the console. Delete it, then open Data Transfer again with the same PS5 user. |
| The transfer needs IPv6 | Turn on IPv6 for the network adapter named on the page, or turn on **Send over IPv4** on the Send back step. |
| The transfer stops after the PS5 connects | Turn off VPN and proxy software on the computer and use the home network. |
| macOS blocks the app | Open System Settings > Privacy & Security and select **Open Anyway**. Move the folder out of Desktop, Downloads and Documents. |
| macOS does not find the PS5 | Turn off **Block all incoming connections** in the firewall options, and allow Local Network access for Terminal. |
| The edits do not appear in the game | Edit a manual save instead of the Autosave and load it with **Load Game**. |
| GarlicSaves is busy | Keep the app open. It waits for its turn and continues automatically. |

The **Help** page in the app lists more solutions. Features shared with Save Garage are described in the
[Save Garage guide](https://savegarage.dev/guide).

## Linux

The PS5 connection uses ports 1004 to 1006, which Linux reserves for administrators. Allow them while the app is in use
and restore the setting afterwards:

```sh
sudo sysctl -w net.ipv4.ip_unprivileged_port_start=1004
sudo sysctl -w net.ipv4.ip_unprivileged_port_start=1024
```
