import csv, collections, json, re, sys
csv.field_size_limit(10**9)
src, out = sys.argv[1], sys.argv[2]
rows = list(csv.DictReader(open(src, encoding='utf-8-sig')))
byid = collections.OrderedDict()
for x in rows: byid.setdefault(x['Deck ID'], []).append(x)
for v in byid.values(): v.sort(key=lambda x: int(x['Prompt #']))
report = []
# 1. duplicate decks: same name + identical question list
seen = {}
for did in list(byid):
    v = byid[did]
    key = (v[0]['Deck'], tuple(x['Question'].strip() for x in v))
    if key in seen:
        report.append(['Removed duplicate deck', v[0]['Deck'], did, f'identical to {seen[key]}'])
        del byid[did]
    else: seen[key] = did
# merge same-name, same-arc, same-phase decks with different content
groups = collections.OrderedDict()
for did, v in byid.items(): groups.setdefault((v[0]['Deck'], v[0]['Guided arc'], v[0]['Phase']), []).append(did)
for key, ids in groups.items():
    if len(ids) > 1:
        keep = ids[0]
        for other in ids[1:]:
            byid[keep] = byid[keep] + byid.pop(other)
        report.append(['Merged same-name decks with different prompts', key[0], ' + '.join(ids), f'{len(byid[keep])} prompts before dedupe'])
def norm(q): return re.sub(r'\s+', ' ', q.strip()).lower()
decks, prompts = [], {}
used = set()
def slug(s):
    b = re.sub(r'[^a-z0-9]+', '-', s.lower().replace('&', 'and')).strip('-'); s2 = b; i = 2
    while s2 in used: s2 = f'{b}-{i}'; i += 1
    used.add(s2); return s2
removed_prompts = 0
for did, v in byid.items():
    qs, seenq = [], set()
    for x in v:
        q = re.sub(r'\s+', ' ', x['Question'].strip())
        if norm(q) in seenq: removed_prompts += 1; continue
        seenq.add(norm(q)); qs.append(q)
    if len(qs) < len(v): report.append(['Removed repeated prompts', v[0]['Deck'], did, f'{len(v)} -> {len(qs)}'])
    f = v[0]; arc = f['Guided arc'].strip()
    if not arc and len(qs) != 200: report.append(['Standalone deck not at 200 prompts', f['Deck'], did, f'{len(qs)} prompts'])
    s = slug(f['Deck'])
    decks.append(dict(id=s, sourceId=did, name=f['Deck'], collection=f['Collection'], audience=f['Audience'],
        style=f['Style'], tier=f['Tier'], arc=arc or None, phase=int(f['Phase']) if f['Phase'].strip() else None,
        ageRange=f['Age range'], intensity=f['Intensity'], contentNote=f['Content note'].strip() or None, count=len(qs)))
    prompts[s] = qs
arcs = collections.defaultdict(list)
for d in decks:
    if d['arc']: arcs[d['arc']].append(d)
arclist = []
for a, ds in arcs.items():
    ds.sort(key=lambda d: (d['phase'] if d['phase'] is not None else 99, d['name']))
    phases = [d['phase'] for d in ds]
    if len(ds) < 3: report.append(['Guided arc with few phases', a, '', f'{len(ds)} phase(s)'])
    if len(set(phases)) != len(phases): report.append(['Guided arc has repeated phase numbers', a, '', str(phases)])
    tiers = collections.Counter(d['tier'] for d in ds)
    arclist.append(dict(id=slug('arc-' + a), name=a, decks=[d['id'] for d in ds], tier=tiers.most_common(1)[0][0] if len(tiers)==1 else min(tiers, key=['free','mid','premium'].index),
        audience=ds[0]['audience'], collection=ds[0]['collection']))
    if len(tiers) > 1: report.append(['Guided arc with mixed tiers', a, '', dict(tiers).__repr__()])
arclist.sort(key=lambda a: a['name'].lower())
decks.sort(key=lambda d: d['name'].lower())
json.dump(dict(decks=decks, arcs=arclist), open(f'{out}/catalog.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(prompts, open(f'{out}/prompts.json', 'w'), ensure_ascii=False, separators=(',', ':'))
with open(f'{out}/../cleanup-report.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['Change', 'Deck or arc', 'Source deck ID', 'Detail']); w.writerows(report)
print('decks', len(decks), 'arcs', len(arclist), 'standalone', sum(1 for d in decks if not d['arc']), 'prompts', sum(map(len, prompts.values())), 'removed prompts', removed_prompts)
print(collections.Counter(r[0] for r in report))
for r in report:
    if r[0] not in ('Removed repeated prompts',): print(r)
