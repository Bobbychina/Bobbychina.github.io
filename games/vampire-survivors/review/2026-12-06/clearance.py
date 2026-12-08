"""Reconstruct exact-frame cohort survival and per-enemy lifetimes from passive replay telemetry."""
from pathlib import Path
from collections import Counter
import json, os, sys, statistics
import numpy as np
import pandas as pd
D=Path(__file__).resolve().parent/'data'
raw=Path(sys.argv[1]) if len(sys.argv)>1 else Path(os.environ['USERPROFILE'])/'.codex/task-artifacts/vs-balance-20261206'
def read(p):return [json.loads(s) for s in p.read_text(encoding='utf8').splitlines() if s]
def km(h,p):
    n=sum(a+b for _,a,b in h);s=1.0
    for dt,a,b in sorted(h):
        if not n:break
        s*=1-a/n
        if s<=1-p+1e-12:return dt/60
        n-=a+b
    return None
def hist_union(hists):
    killed=Counter();cens=Counter()
    for h in hists:
        for t,k,r in h:killed[t]+=k;cens[t]+=r
    return [(t,killed[t],cens[t]) for t in set(killed)|set(cens)]
# Per-actor lifetime cohorts use [start,end). Screen snapshots taken at a boundary
# are classified by that same snapshot timestamp. No enemies is a missing T80.
def calculate(snap,life,end_seconds,a,b):
    b=min(b,end_seconds/60)
    if b<=a:return None
    ss=[x for x in snap if a<=x['at']/60<b]
    bb=[x for x in life if a<=x['minute']<b and x['kind']=='birth']
    ent=[x for x in life if a<=x['minute']<b and x['kind']=='entry']
    good=[s for s in ss if s['n']>=8]; non=[s for s in ss if s['n']>0]
    bh=hist_union(x['hist'] for x in bb);eh=hist_union(x['hist'] for x in ent)
    def cohort_quant(seq):
        return km(hist_union([[(s['frames'],int(s['clear']),int(not s['clear']))] for s in seq]),.5)
    n=sum(x['n'] for x in bb);deaths=sum(x['deaths'] for x in bb);en=sum(x['n'] for x in ent);off=sum(x['off'] for x in bb)
    return dict(a=a,b=b,
         opportunities=len(ss),eligible=len(good),empty=len(ss)-len(non),small=len(non)-len(good),censored=sum(not s['clear'] for s in good),
         medianGroup=statistics.median(x['n'] for x in non) if non else None,
         **{'allNonemptyT80':cohort_quant(non),'cohortT80':cohort_quant(good),'birthP80':km(bh,.8) if n>=8 else None,'entryP80':km(eh,.8) if en>=8 else None},
         born=n,dead=deaths,entered=en,beforeEntry=off,offFraction=off/deaths if deaths else None)

runs=pd.read_csv(D/'runs.csv');dash=json.loads((D/'dashboard.json').read_text(encoding='utf8'))
minute=[];stage=[];audit=[]
bands=[(0,5),(5,10),(10,15),(15,30),(30,42),(42,54)]
for _,m in runs[runs.main_matrix==1].iterrows():
    v=raw/'timing'/m.run
    if not (v/'check.json').exists():raise RuntimeError('Missing timing run '+m.run)
    chk=json.loads((v/'check.json').read_text(encoding='utf8'))
    assert chk['sampleMatch'] and chk['eventMatch']
    snap=read(v/'screen-cohorts.jsonl');life=read(v/'lifetimes.jsonl')
    series=dash[m.run]['s']
    identity=dict(run=m.run,profile=m['profile'],mode=m['mode'],pilot=m.pilot,strategy=m.strategy,seed=m.seed)
    for i,row in enumerate(series):
        z=calculate(snap,life,m.t,i,i+1)
        if z:
            minute.append({**identity,**z})
            if len(row)>25:del row[25:]
            row.extend([z[k] for k in ['cohortT80','birthP80','entryP80','offFraction','eligible','opportunities','small','empty','born','entered']])
    for start,end in bands:
        z=calculate(snap,life,m.t,start,end)
        if z:stage.append({**identity,**z})
    audit.append(chk)
for title,rows in [('timing-minutes.csv',minute),('timing-stages.csv',stage),('timing-integrity.csv',audit)]:
    pd.DataFrame(rows).to_csv(D/title,index=False,encoding='utf-8-sig',float_format='%.6f')
(D/'dashboard.json').write_text(json.dumps(dash,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf8')
print(len(audit),'matching replays;',sum(x['births'] for x in audit),'ordinary enemy observations;',sum(x['groups'] for x in audit),'quarter-minute snapshots')
# A paired change to the initial target acquisition rule only. Held separately
# from the three design versions and their five-strategy acceptance denominators.
aimdir=raw/'aim-visible'
if aimdir.exists():
    pairs=[]
    for p in sorted(aimdir.glob('*/run.json')):
        meta=json.loads(p.read_text(encoding='utf8')); name=meta['runId']
        folder=aimdir/'timing'/name
        chk=json.loads((folder/'check.json').read_text(encoding='utf8'))
        assert chk['sampleMatch'] and chk['eventMatch']
        base=runs[(runs.main_matrix==1)&(runs.profile=='loop')&(runs['mode']=='campaign')&(runs.pilot=='route')&(runs.strategy==meta['id'])].iloc[0]
        assert int(base.seed)==meta['seed']
        for rule,where,t,reason,coins in [('world',raw/'timing'/base.run,base.t,base.reason,base.coins),
                                         ('visible',folder,meta['t'],meta['reason'],meta['coins'])]:
            sn=read(where/'screen-cohorts.jsonl');life=read(where/'lifetimes.jsonl')
            for a,b in [(2,3),(5,10),(15,30),(42,54)]:
                metrics=calculate(sn,life,t,a,b) or dict(a=a,b=b)
                pairs.append(dict(strategy=meta['id'],seed=meta['seed'],aim=rule,reason=reason,gameSeconds=t,finalCoins=coins,**metrics))
    if pairs:pd.DataFrame(pairs).to_csv(D/'aim-pairs.csv',index=False,encoding='utf-8-sig',float_format='%.6f')

