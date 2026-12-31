# Credits

Vice Versa is a modified version of [Save Garage](https://github.com/NotHGM/save-garage), made by
[NotHGM](https://github.com/NotHGM). Save Garage and Vice Versa build on the work of the projects and people below.

**Contents:** [Projects](#projects) · [Services and libraries](#services-and-libraries) ·
[Vice Versa's additions](#vice-versas-additions) · [Contributors to Save Garage](#contributors-to-save-garage) ·
[Research and saves](#research-and-saves) · [Reporters and testers](#reporters-and-testers) ·
[Art, fonts and icons](#art-fonts-and-icons) · [License](#license)

## Projects

| Project | By | License | Used for |
| --- | --- | --- | --- |
| [gta6-save-editor](https://github.com/CoreyLyu76/gta6-save-editor) | [CoreyLyu76](https://github.com/CoreyLyu76) | GPL-3.0 | The starting point of Save Garage: the local service, the money editor and the GarlicSaves client. |
| [GarlicTransfer](https://github.com/earthonion/GarlicTransfer) | [earthonion](https://github.com/earthonion) | GPL-3.0 | PS5 Data Transfer (`vendor/poc`), the GarlicSaves sign-in and the local worker client. |
| [GTA-VI-61-CheatCodes-Unlocker](https://github.com/Eizovoid/GTA-VI-61-CheatCodes-Unlocker) | [EizoVoid](https://github.com/Eizovoid) | GPL-3.0 | The mapping of the 61 story cheats (`engine/cheatdata.py`). |
| [ViceHex](https://github.com/spk-c/ViceHex) | spk-c | GPL-3.0 | Parts of `engine/platforms.py`. |
| [gta6-ps5-to-victory](https://github.com/Noamb15/gta6-ps5-to-victory) | [Noamb15](https://github.com/Noamb15) | MIT | The save container of Xbox, VIctory and Whiplash saves (`engine/xboxsave.py`, `engine/platforms.py`). |
| [SaveRift native vehicle catalog](https://github.com/Joshhooger/HTOS-web/tree/main/static/gta6-cars/native) | SaveRift contributors | Apache-2.0 | Stock vehicle part lists and configuration hashes (`engine/garagestock.py`). |
| [Neon Tide](https://github.com/NeonTideVI/neon-tide) | [NeonTideVI](https://github.com/NeonTideVI) | GPL-3.0-or-later | Vehicle records, community part lists and the police look (`engine/garage.py`, `engine/garagestock.py`, `engine/garagepolice.py`). |
| [GTAVIMap](https://jeanropke.github.io/GTAVIMap/) | [jeanropke](https://github.com/jeanropke) | Data reusable, subject to the rights of the game's owners | Map data: GTAVIMap by jeanropke. The places on the Teleport map and the names of stunt jumps and flights. |
| [gta6-hash-database](https://github.com/NotHGM/gta6-hash-database) | [NotHGM](https://github.com/NotHGM) | MIT | Garment, hair and head shape names. |
| [save-garage, expcodes' fork](https://github.com/expcodes/save-garage) | [expcodes](https://github.com/expcodes) | GPL-3.0 | Merge Cars, the Car Editor Studio, Character glitches, Import 3D models and Body sliders (`engine/mm_gmods154.py`, `engine/mmchar.py`, `engine/mmhq.py`, `engine/charlooks.py`, `ui/mm-studio.css`, `ui/mm-studio-mymods.css` and parts of `ui/app.js`, `ui/garage3d.js` and `ui/viewer3d.js`). |

## Services and libraries

| Name | License | Used for |
| --- | --- | --- |
| [GarlicSaves](https://garlicsaves.com) | Online service | Decrypts and encrypts PS5 saves and derives Data Transfer keys, with the user's own account. |
| [GTA VI Explorer](https://six.mics.dev) by Mic Scripts | Website | Models, colors and hashes of costume pieces, and the city models of the Teleport map. |
| [GTA Fits](https://gtafits.com) | Website | Reference for which garments exist and their colors. |
| [psutil](https://github.com/giampaolo/psutil) by Giampaolo Rodola | BSD-3-Clause | Network adapter details. |
| [cryptography](https://github.com/pyca/cryptography) by the Python Cryptographic Authority | Apache-2.0 or BSD-3-Clause | Encryption for Data Transfer. |
| [three.js](https://threejs.org) by the three.js authors | MIT | The 3D views (`ui/vendor/three`, `ui/vendor/three187`, `ui/vendor/three-next`, `ui/vendor/three-exporter`). |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) by Arseny Kapoulkine; reference decoder by Jasper St. Pierre | MIT | Unpacks 3D models (`ui/vendor/meshoptimizer`). |
| [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) and [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) by Garrett Johnson | MIT | Photo mode in Vice Studio. |

## Vice Versa's additions

| Source | License | Used for |
| --- | --- | --- |
| [LeonidaPedia](https://leonidapedia.wiki) | Website | Shop prices, car facts, part mounts, roof lights, tattoo pictures and prices, and additional 3D models, which the app downloads on demand. |
| [GTA VI Explorer](https://six.mics.dev) by Mic Scripts | Website | Paint records, additional characters, their outfits and hairstyles. |
| [vi-data](https://github.com/ragetools/vi-data) by ragetools | Facts only | Hairstyle names and the hair colors each character can have. |
| [Kerosene](https://github.com/ACDevkit/Kerosene) | MIT | Character names, factory parts and part names. |
| Florinida | GPL-3.0-or-later | Factory parts data. |
| [mod-model-replacement](https://github.com/viper-mods/mod-model-replacement) by viper-mods | LGPL-2.1 | Character names, from the Appearance Menu mod. |
| [gta6-runtime-hashes](https://github.com/shyncf-source/gta6-runtime-hashes) by shyncf-source | Facts only | Skin pieces, tattoo parlor stock and hairstyle names. |
| [SixNG](https://github.com/holdmysocks/SixNG) by holdmysocks | GPL-3.0 | Reads car materials and tattoo positions from the game's files. None of its code is included. |
| [gta6-extractor](https://github.com/BenjaminEmag/gta6-extractor) by BenjaminEmag | GPL-3.0 | Reads tattoo positions from the game's files. None of its code is included. |
| [nosee-ink](https://github.com/NoseeMods/nosee-ink) by NoseeMods | GPL-3.0 | Names of the tattoo positions on the body. |
| [GTA 6 Guides](https://gta6guides.cc) | Website | Hair dye colors. |
| [DriveBay](https://github.com/ImWeeabooTrash/DriveBay) by ImWeeabooTrash | GPL-3.0 | Front, all and rear-wheel drive (`engine/garagedrive.py`, parts of `engine/garage.py` and `ui/app.js`). |
| [Vice Custom](https://github.com/NexusRisen/Vice-Custom) by NexusRisen | GPL-3.0 | Radio stations (`engine/extras_radio.py`), vehicle weapon names (`ui/extras-carfun.js`), vehicles with Engine Upgrade Stage 4 (`engine/extras_engines.py`) and the story fix for a lost Buffalo Skull Chain (`engine/yasmanichain.py`), found by Saintrickyy. |
| [gtaboss.gg](https://gtaboss.gg) | Website | Snorkel lists of the mod shops. |
| [Astra XO](https://github.com/jazzbuzz/astraxo-gta6-save-editor) by JazzBuzz, [Discord](https://discord.gg/vmpcVMerAN) | GPL-3.0 | Race challenge medal codes, the idea of the game modes and part of the vehicle weapon list. |
| [GTA VI Save Library](https://github.com/whiteshark-1975/gta-vi-save-library) by whiteshark-1975 | GPL-3.0 | A race challenge medal code and the names of the race challenges. |
| [VicePeds](https://github.com/FrosttysBots/VicePeds) by FrosttysBots | MIT | Reference list of wearable pieces. None of its code is included. |
| [frostbitten-hair-webgpu](https://github.com/Scthe/frostbitten-hair-webgpu) by Marcin Matuszczyk | MIT | Light on strand hair, after Brian Karis, "Physically Based Hair Shading in Unreal" (SIGGRAPH 2016). |
| Andrew Lauritzen and Michael McCool, "Layered Variance Shadow Maps" (2008) | Paper | Soft shadows. |
| [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com) | CC0 | Skies, furniture, tools, surfaces and fabric scans. |

People whose work is part of the additions:

- [theofficialrhett](https://github.com/theofficialrhett): the meaning of the meal, sleep and training timers.
- [Chockfreak](https://github.com/Chockfreak) and [Data-Spirit](https://github.com/Data-Spirit): names, scan numbers and map markers of the WAiNK spots and underwater discoveries (`engine/waink.py`, GPL-3.0).
- [vinbranco](https://github.com/vinbranco): names and goals of the 80 challenges (`engine/challengetext.py`) and the list of pending deposits (`engine/money.py`), GPL-3.0.
- NotLazy: the names of the headlight colors.
- StarOcean101's GTA VI editor: the item code of the Buffalo Skull Chain.
- [Nicholas-Ferguson](https://github.com/Nicholas-Ferguson): strength levels for a heavy build.
- [Pa-robb](https://github.com/Pa-robb): the Firebug Dominator and its pictures.
- [Paxency](https://github.com/Paxency): the weapon options in Copy to other saves.
- [telos77-afk](https://github.com/telos77-afk): item codes for other characters' clothes.
- [zemabinks](https://github.com/zemabinks): the download helper in `engine/extras_models.py` (GPL-3.0).

## Contributors to Save Garage

| Contributor | Contribution |
| --- | --- |
| [agpple](https://github.com/agpple) | Traditional Chinese translation. |
| [bacedgod](https://github.com/bacedgod) | The export for Garlic Manager. |
| [Boyley1996](https://github.com/Boyley1996) | Custom hash versions, the hash checker, and tattoos and piercings from other characters, from [Save-Garage-Addon](https://github.com/Boyley1996/Save-Garage-Addon). |
| [Byron-aire](https://github.com/Byron-aire) | Relationship Max on a finished save. |
| [Chockfreak](https://github.com/Chockfreak) | Single race trials, races won by track, and magazine and poster scans. |
| [DKSus17](https://github.com/DKSus17) | The Standout vehicles and their photos. |
| [earthonion](https://github.com/earthonion) | Backup and restore of a PS5 download through GarlicSaves. |
| [expcodes](https://github.com/expcodes) | Merge Cars, the Car Editor Studio, Character glitches, Import 3D models and Body sliders. |
| [HelloMoon-1](https://github.com/HelloMoon-1) | PS5 Pro transfers, PS5 menu names in every language, reuse of earlier downloads, saves on this computer, the transfer diagnostic and save padding. |
| [imdontknow](https://github.com/imdontknow) | Names on the Save data tab. |
| [ImNotTom](https://github.com/ImNotTom) | Research into PS5 Pro transfers. |
| [LeeXDA21](https://github.com/LeeXDA21) | Make Bulletproof, and the size of the 16-slot trunk. |
| [LotteWS](https://github.com/LotteWS) | Xbox cloud transfer on Windows. |
| [marczukmichal](https://github.com/marczukmichal) | The Outfit editor and Equip item by hash. |
| [NexusRisen](https://github.com/NexusRisen) | Cash statistics, edit order, the Wardrobe tabs, body-slot previews, outfit photos and weapon pictures. |
| [ongaudi](https://github.com/ongaudi) | Warnings on the Completion page. |
| [RH-J3](https://github.com/RH-J3) | Bulletproof parts on Xbox Series X and the Bulletproof row in the Car Editor Studio. |
| [ShujiJaeger](https://github.com/ShujiJaeger) | Strength, cardio and focus levels, and the capacity bars. |
| [shyncf-source](https://github.com/shyncf-source) | Body positions of tattoos and the names of look pieces. |
| slaysohard (Discord) | The save behind the garage, clothing, property and map research. |
| triniboy64 (Discord) | Nails of other characters. |
| [Tushar49](https://github.com/Tushar49) | Removing items the game keeps outside the outfit, and room for 60 garments. |
| [ultrasliver259-ux](https://github.com/ultrasliver259-ux) | Turkish translation, and the Colors and Display settings. |
| Vix (The Chud) | The Body sliders section in Edit. |
| [zemabinks](https://github.com/zemabinks) | Headlight and tail light tints for imported 3D models. |
| [Zhiuannnn](https://github.com/Zhiuannnn) | Hand-over of queued GarlicSaves jobs to the backup service. |

## Research and saves

| Who | Contribution |
| --- | --- |
| [alfizari](https://github.com/alfizari), with checksum work by [earthonion](https://github.com/earthonion) | Encryption, integrity trailer and header checksum of the save container ([GTA-6-Save-decrypt](https://github.com/alfizari/GTA-6-Save-decrypt)). |
| [LilBigJP](https://github.com/LilBigJP) | The Xbox save header ([ztrx-ps5-save-import](https://github.com/LilBigJP/ztrx-ps5-save-import), GPL-3.0). |
| [Marvisak](https://github.com/Marvisak) and [trustno1-coder](https://github.com/trustno1-coder) | Save folders and manifests of [VIctory](https://github.com/Marvisak/VIctory) and [VIctory-NVIDIA](https://github.com/trustno1-coder/VIctory-NVIDIA) (GPL-3.0). |
| [ardax12](https://github.com/ardax12) | The layout of an Xbox cloud save download ([xbox-cloud-save-downloader](https://github.com/ardax12/xbox-cloud-save-downloader), MIT). |
| [SixNG](https://github.com/holdmysocks/SixNG) (GPL-3.0) and [vicerpf](https://github.com/0x000NULL/vicerpf) (MIT) | Tools used to read the game's item database, text tables and vehicle data. |
| [XenoKing car library](https://www.xenoverse2saveeditor.fun/data/gta6-cars/car_library-v1.11.0.json) | Part lists of 28 Standout vehicles. |
| drip.zk | The save behind Dre'Quan's Widebody Dubsta. |
| AlexZero | The Leonida mod menu, the source of saved outfits and garments. |
| ricothebold (Discord) | Names of the garages in the game. |
| someasshole | The TwistIt research on police vehicles, criminal profiles and physique values. |

## Reporters and testers

[NandoWalker](https://github.com/NandoWalker), [Squelette69](https://github.com/Squelette69),
[davoL337](https://github.com/davoL337), [spec8320](https://github.com/spec8320), Isaac吃人,
[Houtic](https://github.com/Houtic), [Cy9oz](https://github.com/Cy9oz), [EizoVoid](https://github.com/Eizovoid),
[eversi1ver](https://github.com/eversi1ver), Necrul, mr.moony\_, .pedro22., NeoK182, jays8043, 1djj, .88888, albi,
ALT-F4-sudo, angelbanderasudg, beeb.o, chillybinn, dangar._., dari.anis, el-smeagel, Eryskio, hearts4icecoffee, Kumima, Lx152-G4,
magvlas, mattia39casti, mfuery, nametape, nichtlegacy, obossip-pixel, PedroFMBranco, presidentsdaughter,
profentleaner, pxrpxo, raphal1998, raylynx, sauronshotdogs, sayfifty, shadowrx\_, sixsen7, sk666, Spiker,
StackTheFennec, undercoverboss, VexxdOne, ViolenTech, VvVitekVvV, vyriith, vzfg, WWRRRYYYYY, xPiwi and zondazar.

## Art, fonts and icons

Except where the table says GPL-3.0, these files are not covered by the GPL. [`ui/art/CREDITS.md`](ui/art/CREDITS.md) lists the sources of the pictures.

| What | Source | License |
| --- | --- | --- |
| GTA VI artwork (`ui/art`) | [Rockstar Games' GTA VI website](https://www.rockstargames.com/VI) | © Rockstar Games / Take-Two Interactive |
| Weapon and vehicle pictures (`ui/art/weapons`, `ui/art/vehicles`) | [GTA Wiki](https://gta.wiki) | Images of GTA VI, used as fair use |
| Mission images and some descriptions | [GTABase.com's GTA 6 missions guide](https://www.gtabase.com/gta-6/missions/) | Used with credit |
| Teleport map (`ui/map`) | GTA VI's map data | Game data © Rockstar Games / Take-Two Interactive |
| Character hairstyles (`ui/wardrobe/own-hair`) | Vice Versa | GPL-3.0 |
| Tattoo drawings (`ui/art/tattoo-own`) | Vice Versa, with lettering in Rye and UnifrakturCook | GPL-3.0; fonts SIL OFL 1.1 |
| [Archivo](https://github.com/Omnibus-Type/Archivo) and [Onest](https://fonts.google.com/specimen/Onest) | Omnibus-Type; the Onest project authors | SIL OFL 1.1 (`ui/fonts`) |
| [Bebas Neue](https://github.com/dharmatype/Bebas-Neue), [Figtree](https://github.com/erikdkennedy/figtree), [Bungee](https://github.com/djrrb/Bungee), [Oswald](https://github.com/googlefonts/OswaldFont), [Barlow Condensed](https://github.com/jpt/barlow), Alfa Slab One and Bowlby One | Their authors | SIL OFL 1.1 (`ui/fonts/VC-OFL.txt`) |
| [Lucide](https://lucide.dev) icons | Lucide Icons and contributors | ISC (`ui/icons-LICENSE.txt`) |
| GitHub and Discord marks | [Simple Icons](https://simpleicons.org) | CC0 |

## License

Vice Versa and Save Garage are licensed under the GNU General Public License v3.0 (see [LICENSE](LICENSE)), with the
additional terms in [NOTICE](NOTICE). The projects above keep their own licenses.
