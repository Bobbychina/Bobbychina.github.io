"""Summarise real expedition browser runs. python analyze.py RAW PREVIOUS_RAW [--zip]"""
import argparse
import csv
import hashlib
import json
import statistics
import zipfile
from bisect import bisect_right
from collections import Counter
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
GAME = HERE.parents[2]
BANDS = [(0, 2), (2, 3), (3, 6), (6, 12), (12, 19), (19, 26)]
LONG = [(0, 10), (10, 26), (26, 35), (35, 45), (45, 60), (60, 75), (75, 90)]
STAGES = [(0, 360), (360, 720), (720, 1140), (1140, 1560)]
RAWFILES = ['run.json', 'seconds.jsonl', 'events.jsonl', 'lifetimes.jsonl', 'screen-cohorts.jsonl', 'diagnosis.json']

def read_json(f):
    return json.loads(f.read_text(encoding='utf-8'))

def records(f):
    return [json.loads(line) for line in f.read_bytes().splitlines() if line]

def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def median(v):
    v = [x for x in v if x is not None]
    return statistics.median(v) if v else None

def frac(a,b):
    return a/b if b else None

def km(groups, p):
    counts = Counter()
    for group in groups:
        for frame, dead, censored in group:
            counts[frame,0] += dead
            counts[frame,1] += censored
    risk = sum(counts.values())
    survival = 1.
    for f in sorted({f for f,_ in counts}):
        survival *= 1-counts[f,0]/risk
        if survival <= 1-p+1e-12:
            return f/60
        risk -= counts[f,0]+counts[f,1]
    return None

def save_csv(name, rows):
    with (HERE/name).open('w',encoding='utf-8-sig',newline='') as f:
        keys = list(dict.fromkeys(k for r in rows for k in r))
        w=csv.DictWriter(f,keys)
        w.writeheader()
        for r in rows:
            w.writerow({k:round(v,6) if isinstance(v,float) else v for k,v in r.items()})

def summarize(folder, group, previous):
    m = read_json(folder/'run.json')
    ss = records(folder/'seconds.jsonl')
    ev = records(folder/'events.jsonl')
    co = records(folder/'screen-cohorts.jsonl')
    lf = records(folder/'lifetimes.jsonl')
    obs = read_json(folder/'diagnosis.json')
    tag = dict(group=group, strategy=m['id'], seed=m['seed'])
    start = next(e for e in ev if e['type']=='start')
    assert not m['cheated'] and m['coins']==start['initialCoins']+m['earned']-m['spent']
    assert sha(folder/'seconds.jsonl') == m['sampleHash'] and sha(folder/'events.jsonl') == m['eventHash']
    assert all(actual_hash(GAME/key)==value for key,value in m['sourceHashes'].items())
    assert actual_hash(HERE/'experiment.cjs') == m['experiment']['harness']
    extra=m['experiment'].get('shopClock')
    if group in ('fast','both'):
        assert extra and extra['variantHash']==actual_hash(HERE/'shop-trial.cjs'),folder
        binary=(GAME/'review/2026-12-06/probe.js').read_bytes()
        binary=binary.replace(b"shopDue+=cfg.id==='E'?24:",b"shopDue+=cfg.id==='E'?4:")
        if group=='both':
            binary=binary.replace(b"novice=cfg.id==='E',",b"novice=false,")
        assert hashlib.sha256(binary).hexdigest()==extra['effectiveProbeHash'],folder
        visits=[e['t'] for e in ev if e['type']=='visit']
        assert len(visits)>2 and abs(visits[1]-visits[0]-4)<.02,folder
    if group=='budget':
        experiment=m['experiment']['salvageReserve']
        gear=(GAME/'js/game/gear.js').read_bytes()
        target=gear.replace(b'var coins = VS.Shop.earn(game, batches * 5);',
                            b'var coins = VS.Shop.collectCoins(game, batches * 5);')
        assert experiment['variantHash']==actual_hash(HERE/'salvage-trial.cjs') and gear!=target
        assert hashlib.sha256(target).hexdigest()==experiment['effectiveGear']
    times=[r['t'] for r in ss]
    def at(t):
        return ss[max(0,bisect_right(times,t)-1)]
    compare = previous/folder.name
    replay = None
    if compare.exists() and group=='matrix':
        other = read_json(compare/'run.json')
        replay = all(m[k]==other[k] for k in ['sampleHash','eventHash'])
        assert replay,folder
    if compare.exists() and group=='long':
        # Ignore the explicit cap event and the optional stop-time sample at 35:00.
        replay = True
        for name, new in [('seconds.jsonl',ss),('events.jsonl',ev)]:
            old=records(compare/name)
            replay &= [r for r in old if r['t']<2100] == [r for r in new if r['t']<2100]
        assert replay,folder
    routes=[]; pending=None
    for e in ev:
        if e['type']=='route_start':
            assert pending is None, (folder,e)
            pending=e
        if e['type']=='route_end' and pending:
            ok='完成' in e['detail']
            routes.append((pending,e['t'],ok))
            pending=None
    if pending:
        ok=len([x for x in routes if x[2]]) < m['done']
        routes.append((pending,m['t'],ok))
    assert sum(int(x[2]) for x in routes)==m['done'] and len(routes)==m['done']+m['failed'],folder
    contracts=[]
    for st,end,ok in routes:
        start_t=st['t']
        # For mission-level damage use timestamps of hits, not rounded 1-second wallet samples.
        hits=[h for h in ev if h['type']=='hit' and start_t<h['t']<=end]
        contracts.append(dict(**tag,start=start_t,end=end,kind=st['id'],seconds=end-start_t,success=int(ok),fee=st['fee'],
                              paid=st['reward'] if ok else 0,net=(st['reward'] if ok else 0)-st['fee'],
                              hitLoss=sum(h['loss'] for h in hits),hits=len(hits)))
    attempted=obs['attempts']
    poor=sum(not a['ok'] and a['coins']<{'relay':0,'hunt':18,'courier':12}[a['id']] for a in attempted)
    cuts_used=sum(c['before'] for c in obs['cuts'] if c['boss'])
    hunts=sum(r['kind']=='hunt' and r['success'] for r in contracts)
    late_hunts=0
    if group!='long':
        for chapter,boss_total in enumerate([1,1,2,1],1):
            appeared=0
            for note in (c for c in obs['cuts'] if c['chapter']==chapter):
                if note['hunted'] and appeared==boss_total: late_hunts+=1
                if note['boss']: appeared+=1
    firsts=set()
    novelty=[]
    for e in ev:
        key=None
        if e['type']=='new_content': key=('content',e['id'])
        if e['type']=='chapter_rule': key=('rule',e['id'])
        if e['type']=='route_offer':
            for option in e['choices']:
                k=('route',option)
                if k not in firsts: firsts.add(k); novelty.append(e['t'])
        if e['type']=='commission': key=('commission',(e['count']-1)%3)
        if key and key not in firsts: firsts.add(key); novelty.append(e['t'])
    stage_boss=[]; bins=[]
    def band(a_min,b_min):
        a=a_min*60; b=min(b_min*60,m['t']); span=b-a
        if span<=0:return
        # The frame clock can read 1140.983 after a stage change. Sample each
        # complete game second once at its midpoint, even across those offsets.
        rows=[at(t+.5) for t in range(int(a),int(b))]
        field=[r for r in obs['rows'] if a<r['t']<=b]
        evs=[e for e in ev if a<=e['t']<b or (e['t']==b==m['t'])]
        stock=[x for x in evs if x['type']=='shelf']
        prices=[]; minutes=[]
        for shelf in stock:
            qs=[o['price'] for o in shelf['offers'] if o and o['id'].split('/')[0] not in ('supply','forge')]
            t=shelf['t']
            inc=at(t)['earned']-at(max(0,t-60))['earned']
            if qs and t and inc>0:
                q=median(qs); prices.append(q); minutes.append(q*min(60,t)/60/inc)
        def cohort_time(s):
            if group=='long': return s['at']
            return min(s['at'],STAGES[s['stage']-1][1]-1e-6)
        views=[s for s in co if a<=cohort_time(s)<b]
        groups=[s for s in views if s['n']>=8]
        born=[s for s in lf if s['kind']=='birth' and a<=s['minute']*60<b]
        entered=[s for s in lf if s['kind']=='entry' and a<=s['minute']*60<b]
        visits=[e for e in evs if e['type']=='visit']
        fresh=sorted({t for t in novelty if a<=t<b} | {a,b})
        delta=lambda k:at(b)[k]-at(a)[k]
        f=at(b)['forge']
        out=dict(**tag,start=a_min,stop=b_min,exposure=span,complete=int(span>=(b_min-a_min)*60-.01),
            t80=km([[(s['frames'],int(s['clear']),int(not s['clear']))] for s in groups],.5),
            eligible=len(groups),snapshots=len(views),censored=sum(not s['clear'] for s in groups),
            empty=sum(s['n']==0 for s in views),small=sum(0<s['n']<8 for s in views),
            entry80=km([s['hist'] for s in entered],.8) if sum(s['n'] for s in entered)>=8 else None,
            born=sum(s['n'] for s in born),off=sum(s['off'] for s in born),dead=sum(s['deaths'] for s in born),
            dps=delta('actual')/span,mainDps=delta('main')/span,spawnHpPS=delta('spawnHP')/span,
            hpLow=frac(sum(r['hp']<=.30*r['maxHP'] for r in rows),len(rows)),
            hpFull=frac(sum(r['hp']>=.99*r['maxHP'] for r in rows),len(rows)),hitsPM=delta('hits')*60/span,
            lossesPM=delta('hpLost')*60/span,hpEnd=at(b)['hp'],maxHpEnd=at(b)['maxHP'],
            killsPM=delta('kills')*60/span,fieldPeak=max((r['screenMax'] for r in rows),default=None),
            screenMedian=median(r['screen'] for r in rows),enemyHP=median(r['enemyHP'] for r in rows),
            earnedPM=delta('earned')*60/span,spentPM=delta('spent')*60/span,spentShare=frac(delta('spent'),delta('earned')),
            cash=at(b)['coins'],price=median(prices),priceMinutes=median(minutes),nPricedShelves=len(prices),
            shelfEmpty=frac(sum(r['shelf']==0 for r in field),len(field)),
            permEmpty=frac(sum(r['permanent']==0 for r in field),len(field)) if group!='long' else None,
            shelfEmptyWithPerm=frac(sum(r['shelf']==0 and r['permanent']>0 for r in field),len(field)) if group!='long' else None,
            permEmptyRich=frac(sum(r['permanent']==0 and r['coins']>=120 for r in field),len(field)) if group!='long' else None,
            trainingEmpty=frac(sum(r['training']==0 for r in field),len(field)) if group!='long' else None,
            salvageShare=frac(sum(len(set(r['equipped'].split('/')) & {'sieve','weight','magnet'})>=2 for r in field),len(field)),
            visits=len(visits),buyingVisits=sum(bool(e['actions']) for e in visits),effStock=median(r['eff'] for r in rows),
            paidRolls=delta('rolls'),commission=delta_comm(at(a),at(b)),forgeRank=sum(f['ranks'].values()) if f else None,
            forgeVigor=f['ranks']['vigor'] if f else None,
            freshMax=max((y-x for x,y in zip(fresh,fresh[1:])), default=None),
            nNovel=sum(a<=t<b for t in novelty),
            activeShare=frac(sum(bool(r['active']) for r in field),len(field)))
        bins.append(out)
    for start_min,end_min in (LONG if group=='long' else BANDS):
        band(start_min,end_min)
    if group!='long':
        for n,(a,b) in enumerate(STAGES,1):
            if m['t']<b:break
            kills=[e['t'] for e in ev if e['type']=='boss_kill' and a<e['t']<=b]
            spawns=[e['t'] for e in ev if e['type']=='boss_spawn' and a<e['t']<=b]
            if kills and len(kills)==len(spawns):
                post=[e for e in ev if kills[-1]<e['t']<b]
                stage_boss.append(dict(**tag,chapter=n,spawn=spawns[-1],kill=kills[-1],ttk=kills[-1]-spawns[-1],end=b,
                    wait=b-kills[-1],postKills=at(b)['kills']-at(kills[-1])['kills'],
                    postContracts=sum(e['type']=='route_start' for e in post),
                    postNew=sum(e['type']=='new_content' for e in post)))
    buys=[e for e in ev if e['type']=='buy']
    perm_buys=[e for e in buys if e['id'].split('/')[0] not in ('supply','forge')]
    endrow=at(m['t']); ranks=(endrow['forge'] or {}).get('ranks',{})
    last=next((e for e in reversed(ev) if e['type']=='end'),{})
    poor_other=sum(not z['ok'] for z in attempted)-poor
    out=dict(**tag,hunter=m['hunter'],seedRules='/'.join(m['rules']),t=m['t'],result=m['reason'],lastReported=m['lastHit'],
       hitProbe=last.get('lastHit',''),lv=m['lv'],kills=m['kills'],cash=m['coins'],earned=m['earned'],spent=m['spent'],
       orb=endrow['orbCoins'],levelGold=endrow['levelCoins'],routeGold=sum(r['paid'] for r in contracts),
       otherGold=m['earned']-endrow['orbCoins']-endrow['levelCoins']-sum(r['paid'] for r in contracts),
       provided=m['routes'],attempted=len(attempted),accepted=len(contracts),unfunded=poor,otherDenied=poor_other,won=m['done'],
       lost=m['failed'],declined=m['routes']-len(attempted),hunts=hunts,cutsApplied=cuts_used,cutsUnused=hunts-cuts_used,
       huntsAfterFinal=late_hunts if group!='long' else None,
       maxSeen=m['maxVisible'],lastPermanent=max((b['t'] for b in perm_buys),default=None),
       mainWeapons='/'.join(endrow['weapons']),hpMax=endrow['maxHP'],lastForge=json.dumps(ranks,ensure_ascii=False),
       expectedOrbLedger=m['earned']-endrow['orbCoins']-sum(obs['receipts'].values()),
       acceleration=m['speed'],samples=m['samples'],events=m['events'],oldReplay=replay,
       sampleHash=m['sampleHash'],eventHash=m['eventHash'])
    assert out['otherGold']>=0 and hunts>=cuts_used
    if group!='long':
        # Each campaign boss carries firstBoss or levelUp. A boss that leaves
        # alive at the clock boundary earns no bounty.
        boss_gold=sum(100+50*next(i for i,(_,b) in enumerate(STAGES) if e['t']<=b)
            for e in ev if e['type']=='boss_kill')
        out['bossGold']=boss_gold
        out['salvageGold']=out['otherGold']-boss_gold if m['hunter']!='broker' else None
        if out['salvageGold'] is not None: assert out['salvageGold']>=0
    if group!='budget': assert out['expectedOrbLedger']==0,folder
    return out,bins,contracts,stage_boss

def delta_comm(a,b):
    return (b['forge'] or {}).get('done',0)-(a['forge'] or {}).get('done',0)

@lru_cache(None)
def actual_hash(path):
    return sha(path)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('raw',type=Path)
    ap.add_argument('previous',type=Path)
    ap.add_argument('--zip',action='store_true')
    a=ap.parse_args()
    runs=[]; bands=[]; missions=[]; bosses=[]; folders=[]
    for group,n in [('matrix',25),('steer',5),('fast',5),('both',5),('relay',5),('long',5),('budget',5)]:
        cases=sorted((a.raw/group).glob('*/run.json'))
        assert len(cases)==n,(group,len(cases))
        for case in cases:
            r,b,c,s=summarize(case.parent,group,a.previous)
            runs.append(r); bands+=b; missions+=c; bosses+=s
            folders.append((group,case.parent))
    save_csv('runs.csv',runs);save_csv('bands.csv',bands);save_csv('contracts.csv',missions);save_csv('bosses.csv',bosses)
    if a.zip:
        with zipfile.ZipFile(HERE/'raw-evidence.zip','w',zipfile.ZIP_DEFLATED,compresslevel=4) as z:
            for group,folder in folders:
                for name in RAWFILES:
                    z.write(folder/name,'/'.join((group,folder.name,name)))
    proof=dict(runs=len(runs),groups=dict(Counter(r['group'] for r in runs)),samples=sum(r['samples'] for r in runs),
               events=sum(r['events'] for r in runs),repeatedCampaign=sum(r['oldReplay'] is True and r['group']=='matrix' for r in runs),
               repeatedEndlessPrefix=sum(r['oldReplay'] is True and r['group']=='long' for r in runs),
               rawFiles=len(folders)*len(RAWFILES),productionSources=len(read_json(folders[0][1]/'run.json')['sourceHashes']),
               secondsHashVerified=True,eventsHashVerified=True,walletsReconciled=True)
    if a.zip: proof['rawZipSHA256']=sha(HERE/'raw-evidence.zip')
    (HERE/'verification.json').write_text(json.dumps(proof,indent=2),encoding='utf-8')
    print('Verified',len(runs),'runs;',len(bands),'periods;',len(missions),'accepted missions;',len(bosses),'chapter boss tails.')
if __name__=='__main__':
    main()
