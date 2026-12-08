"""Package verified raw runs and export the two optional endless sensitivity matrices."""
from pathlib import Path
import argparse,os,json,zipfile,csv,hashlib
d=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('raw',nargs='?',type=Path,default=Path(os.environ['USERPROFILE'])/'.codex/task-artifacts/vs-balance-20261206')
parser.add_argument('--tables-only',action='store_true')
args=parser.parse_args()
root=args.raw
records=[]
for meta in sorted(root.glob('presets/*/*/run.json')):
    m=json.loads(meta.read_text(encoding='utf8'))
    for filename,field in [('seconds.jsonl','sampleHash'),('events.jsonl','eventHash')]:
        assert hashlib.sha256((meta.parent/filename).read_bytes()).hexdigest()==m[field]
    ev=[json.loads(v) for v in (meta.parent/'events.jsonl').read_text(encoding='utf8').splitlines()]
    assert m['coins']==next(e['initialCoins'] for e in ev if e['type']=='start')+m['earned']-m['spent']
    records.append({**{k:m[k] for k in ['preset','runId','id','seed','t','reason','lastHit','lv','kills','coins','earned','spent','measuredSpeed','samples','events']},'path':str(meta.parent.relative_to(root)).replace('\\','/')})
if records:
    with (d/'data/preset-outcomes.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(records[0]));w.writeheader();w.writerows(records)
reference=root/'loop-campaign-C-61103-b240-route/run.json'
repeat=root/'verification/loop-campaign-C-61103-b240-route/run.json'
if reference.exists() and repeat.exists():
    a,b=[json.loads(p.read_text(encoding='utf8')) for p in [reference,repeat]]
    assert a['sampleHash']==b['sampleHash'] and a['eventHash']==b['eventHash']
    print('base profile parameter extraction: both logs byte-identical')
if args.tables_only:
    raise SystemExit(0)
archive=d/'data/raw-runs.zip'
with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6,allowZip64=True) as z:
    for p in sorted(root.rglob('*')):
        if p.is_file() and p.suffix in ('.jsonl','.json'):z.write(p,p.relative_to(root))
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    print('archive',len(z.namelist()),'files',archive.stat().st_size,'bytes; sensitivity runs',len(records))

