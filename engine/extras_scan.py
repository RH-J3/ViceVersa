# Vice Versa, based on Save Garage by NotHGM - GNU GPL v3 with the additional terms in NOTICE; see LICENSE.
import jsonedit as je
import savebrowse

def label(path, skip):
    return ' / '.join(str(savebrowse.label(x)) if isinstance(x, str) else '[%d]' % x for x in path[skip:]
                      if x not in ('$data', '$content')) or str(savebrowse.label(path[-1]))

def leaves(txt, budget, long, skip=1, whole=False, means=False):
    out = []

    def plain(raw):
        return savebrowse._kind(raw) not in ('object', 'array')

    def walk(members, path):
        for k, raw in members:
            if len(out) >= budget:
                return
            p = path + [k]
            kind = savebrowse._kind(raw)
            if kind in ('object', 'array'):
                kids = je.members(raw)
                if kind == 'array' and len(kids) > long and (not whole or all(plain(r) for _, r in kids)):
                    out.append({'path': p, 'label': label(p, skip), 'kind': 'array', 'count': len(kids),
                                'first': [r.decode('utf-8', 'replace')[:40] for _, r in kids[:long] if plain(r)]})
                    continue
                walk(kids, p)
            else:
                item = {'path': p, 'label': label(p, skip), 'kind': kind, 'raw': raw.decode('utf-8', 'replace')[:120]}
                m = savebrowse._means(kind, raw) if means else None
                if m:
                    item['means'] = m
                out.append(item)

    walk(je.members(txt), [])
    return out
