# The vehicles that take Engine Upgrade Stage 4 come from Vice Custom by NexusRisen
# (https://github.com/NexusRisen/Vice-Custom, GPL-3.0).
STAGE4 = 0x390a5705
MODELS = {
    0x2ea68690: 'Rhino Tank',
    0x45990315: 'Ridgway',
    0x2189d250: 'APC',
    0x5a9ec131: 'Brigade',
    0xd80f4a44: "'92 Patriot",
}
NAME = 'Engine Upgrade Stage 4'

def apply(mods, name):
    for mh in MODELS:
        mods.setdefault(mh, {}).setdefault('engine', ('%08x' % STAGE4, '', True))
    name.setdefault(STAGE4, NAME)
