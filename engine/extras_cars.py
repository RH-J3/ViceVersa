# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import featurelib as fl
import vehicleshare as vs

def export(b, key):
    try:
        return vs.export(b, key), None
    except fl.FeatureError as e:
        return None, str(e)

def drive_set(v):
    return v['driveSet'] if v.get('driveSet') and v['driveSet'] != v['model'] else None

def drive_lost(v, car):
    return bool(drive_set(v)) and not (car or {}).get('drive')

def room(cur):
    return {'freeSpots': [s['id'] for s in cur.get('spots') or [] if s.get('free') and not s.get('ambient')
                          and not s.get('experimental') and not s.get('notInGame')],
            'room': max(0, (cur.get('maxVehicles') or 40) - len(cur.get('vehicles') or []))}
