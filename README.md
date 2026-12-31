<p align="center"><img src="assets/vice-versa-logo.png" alt="Vice Versa" width="160"></p>

<h1 align="center">Vice Versa</h1>

<p align="center"><b>A story mode save editor for GTA VI on PS5 and Xbox Series X|S.</b><br>
An unofficial, modified version of Save Garage.</p>

<p align="center">
  <a href="https://github.com/RH-J3/ViceVersa/releases/latest"><b>Download</b></a> &nbsp;·&nbsp;
  <a href="#features"><b>Features</b></a> &nbsp;·&nbsp;
  <a href="#getting-started"><b>Getting started</b></a> &nbsp;·&nbsp;
  <a href="docs/guide.md"><b>Guide</b></a> &nbsp;·&nbsp;
  <a href="CREDITS.md"><b>Credits</b></a>
</p>

<p align="center"><img src="assets/screens/vice-versa.jpg" alt="The Vice Versa start page: Crew, Closet, Garage, Guns, Money, Progress, Map and Save file" width="900"></p>

Based on Save Garage by NotHGM (https://github.com/NotHGM/save-garage)

> [!IMPORTANT]
> Vice Versa is not the official Save Garage. NotHGM does not make, check or support it. Please do not ask for help with
> Vice Versa in Save Garage's issues or Discord. The official app is available only from
> https://github.com/NotHGM/save-garage/releases, and its author can be supported at https://savegarage.dev/support.

## Features

Vice Versa includes everything in Save Garage and adds the features below. *Experimental* features are
not confirmed on every console: use them on a spare save first.

### Vehicles

| Feature | Description | Status |
| --- | --- | --- |
| Vice Studio | A 3D showroom for cars, characters and weapons, with day, dusk and night lighting, a parts editor, camera presets, photo mode and picture export up to 4K. | Stable |
| Car facts and prices | Shop price of every part, performance figures and side-by-side comparison of any two cars. | Stable |
| Car check | Compares edited parts with the parts the game fits to that car before the save is sent. | Stable |
| Walk your garage | A 3D garage to walk through, with every car of the save in its own paint and parts. Selecting a car opens it in the car editor. For computers. | Stable |
| My garage | Every vehicle in the save with its value, speed, power and location. Repair, refuel, clean or upgrade all of them at once. | Experimental |
| Car shelf | Keeps more cars than the garages hold and swaps one in when it is wanted. | Experimental |
| Factory parts | Factory parts and complete factory builds, including parts the shops do not sell, and adjustable wear. | Experimental |
| Drive type | Front, all or rear-wheel drive. | Experimental |
| Vehicle weapons | Weapons from armed vehicles on other cars. | Experimental |
| Radio station | The station each car starts on. | Experimental |
| Car restore | Restores a car from an earlier download of the save. | Experimental |
| Standout spawns | Returns hideout cars and places standout vehicles as parked. | Experimental |

### Characters

| Feature | Description | Status |
| --- | --- | --- |
| Outfit editor | A 3D clothes shop, by day or night, with a card for each worn piece, clothing and gear by category, color options and photo mode. | Stable |
| Outfits people wear | 1,098 complete outfits from the game's characters. | Experimental |
| Play as | 1,117 additional characters, with search by hair, beard, story role and mission. | Experimental |
| Face and body | Eyebrows, lashes, beard, eyes, make-up, nails, piercings, freckles and scars, each selectable on its own. | Experimental |
| Body skin and build | Matches the body's skin tone to the face and shows each character's own build in 3D. | Experimental |
| Tattoos | Tattoo parlor designs with prices, shown on the 3D body in place, and tattoos from other characters. | Experimental |
| Hair and make-up | Haircuts, dyes, beards and make-up previewed in 3D. | Stable |
| Face recovery | Restores a face that is missing from the save. | Experimental |
| Relationship hold | Uses the game's own lock to keep the relationship at 4 of 4. | Experimental |
| Needs | Switches off hunger, tiredness and fitness loss for each character. | Experimental |

### Progress and save tools

| Feature | Description | Status |
| --- | --- | --- |
| Chapter guard | Lists what can be missed in each chapter: when it opens, when it closes and what it is worth. | Stable |
| Loot finder | Lists the stash bags in every trunk with their value, and fills them. | Experimental |
| My routine | Applies a chosen set of repeated edits in one step. | Experimental |
| Replay a mission | Starts from an older save with today's money, skills, weapons, clothes, tattoos and cars. | Experimental |
| Challenge codes | Shares a goal and a starting point as a short code. | Experimental |
| Silent guns | Silent shots and endless ammunition, set for each gun. | Experimental |
| Game modes | Three presets: Unstoppable, From nothing and Living large. | Experimental |
| Missable clothes | Reopens the two yard sales and adds the two missable clothing prizes. | Experimental |
| Encounters | Makes finished street encounters available again. | Experimental |
| WAiNK spots | Marks single WAiNK spots and underwater discoveries as found, with their map markers. | Experimental |
| Buffalo Skull Chain fix | Continues the story when the chain was lost before its sale. | Experimental |
| Compare saves | Shows every value that differs between two saves. | Stable |
| Check my save | Finds values known to cause problems on a console and offers a fix. | Stable |
| Use from a Mac | Opens the editor on a paired Mac on the same home network. Off by default. | Experimental |

## Getting started

Download the package for your system from the
[Releases page](https://github.com/RH-J3/ViceVersa/releases/latest).

| System | File | Start |
| --- | --- | --- |
| Windows 10 and 11, app | `ViceVersa-<version>-windows-app.zip` | Unzip, then open `ViceVersa.exe` |
| Windows 10 and 11, browser | `ViceVersa-<version>-windows-x64.zip` | Unzip, then open `Start Vice Versa.bat` |
| macOS | `ViceVersa-<version>-macos.zip` | Unzip, then open `Start Vice Versa.command` |
| Linux x64 | `ViceVersa-<version>-linux-x64.tar.gz` | Unpack, then run `./SaveGarage --open` |

The Windows packages do not need Python. `SHA256SUMS.txt` lists the checksum of each file.

- **PS5:** the save is transferred through the console's Data Transfer feature.
- **Xbox:** the save is transferred through the Xbox app on Windows. On a Mac, Vice Versa can download and edit an Xbox
  save; sending it back requires Windows.

The [guide](docs/guide.md) describes each step.

## Backups

Keep a backup of every save before editing it. Edit a manual save, not the Autosave. An unsupported part or value can
prevent a car or a save from loading.

## Updates

Vice Versa checks its [Releases page](https://github.com/RH-J3/ViceVersa/releases) at startup and once an hour.

- An **Update** button appears when a new version is available. Automatic installation is optional.
- Only changed files are downloaded, over HTTPS, and each one is verified against its SHA-256 checksum.
- Saves, backups and settings are not affected.
- The previous version can be restored from the update window. A version that fails to start is rolled back automatically.
- The check is a standard request to github.com. No information about the player, the console or the saves is sent.

## Running from source

Python 3.9 or later is required.

```
pip install -r requirements.txt
python engine/main.py --open
```

The optional native library in `scripts/vvcore` speeds up reading and writing saves. Without it, the app uses its
Python implementation.
`scripts/package_release.sh` builds the release packages on Linux.

## License

Vice Versa is free software under the GNU GPL v3 with the additional terms in [NOTICE](NOTICE), the same license as Save
Garage. It comes with no warranty.

Save Garage © 2026 NotHGM. The projects and data sources used are listed in [CREDITS.md](CREDITS.md). "Save Garage" and
its logo belong to NotHGM. GTA VI artwork © Rockstar Games. Vice Versa is a fan-made tool and is not made, approved or
endorsed by Rockstar Games or Take-Two Interactive.
