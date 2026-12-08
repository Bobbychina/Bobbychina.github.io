"""Aggregate actual browser logs. Run from any directory with Python 3 + NumPy."""
from pathlib import Path
import sys, os, json, csv, hashlib, itertools, statistics
from collections import Counter
import numpy as np

HERE=Path(__file__).resolve().parent
RAW=Path(sys.argv[1]) if len(sys.argv)>1 else Path(os.environ['USERPROFILE'])/'.codex/task-artifacts/vs-balance-20261206'
OUT=HERE/'data'
OUT.mkdir(exist_ok=True)
STAGES=[(0,300),(300,600),(600,900),(900,1800),(1800,2520),(2520,3240)]
def jsonl(p):
    with p.open(encoding='utf-8') as f:
        return [json.loads(s) for s in f if s.strip()]
def med(seq):
    v=[x for x in seq if x is not None and np.isfinite(x)]
    return float(np.median(v)) if v else None
def km(cohorts):
    """Kaplan–Meier median, with outstanding cohorts censored at the stage transition or run end."""
    times={}
    for e in cohorts:
        fail,censor=times.get(e['dt'],(0,0))
        times[e['dt']]=(fail+int(e['clear']),censor+int(not e['clear']))
    n=len(cohorts);surv=1.
    for t,(f,c) in sorted(times.items()):
        surv*=1-f/n
        if surv<=.5:return t
        n-=f+c
    return None
def write_csv(name,rows):
    if not rows: return
    keys=list(dict.fromkeys(k for r in rows for k in r))
    with (OUT/name).open('w',newline='',encoding='utf-8-sig') as f:
        wr=csv.DictWriter(f,fieldnames=keys);wr.writeheader()
        for row in rows:wr.writerow({k:round(v,5) if isinstance(v,float) else v for k,v in row.items()})
def jaccard(a,b):
    return len(a&b)/len(a|b) if a|b else None
def meta(m):
    return dict(run=m['runId'],profile=m['profile'],mode=m['mode'],pilot=m.get('pilot','circle'),strategy=m['id'],seed=m['seed'],batch=m['batch'])
runs=[];periods=[];minutes=[];breaks=[];purchase=[];similar=[];qadata=[];events_out=[];controls=[];paths={};dash={}
for meta_file in sorted(RAW.glob('*/run.json')):
    m=json.loads(meta_file.read_text(encoding='utf8'));d=meta_file.parent
    samples=jsonl(d/'seconds.jsonl'); events=jsonl(d/'events.jsonl'); tag=meta(m)
    tt=np.array([r['t'] for r in samples],dtype=float);tend=tt[-1]
    work=m['batch']==240 and 'seedcontrol' not in m['runId']
    initial=next(e['initialCoins'] for e in events if e['type']=='start')
    sample_ok=all(np.diff(tt)>0) and max(np.diff(tt))<=1.03
    assert sample_ok and abs(tend-m['t'])<.002 and m['cheated'] is False
    assert m['coins']==initial+m['earned']-m['spent']
    for file,field in [('seconds.jsonl','sampleHash'),('events.jsonl','eventHash')]:
        assert hashlib.sha256((d/file).read_bytes()).hexdigest()==m[field]
    for s in samples:
        assert s['main']<=s['actual']+.02 and s['actual']<=s['gross']+.1 and s['eff']<=s['afford']<=s['legal']
    field_arrays={k:np.array([s[k] for s in samples],dtype=float) for k in ['earned','spent','actual','main','kills','hpLost','hits','spawnHP','spawnN','orbXP','goldXP','levelCoins','orbCoins','sheet','healed','lifeHeal','purchases']}
    def at(k,x):return float(np.interp(x,tt,field_arrays[k]))
    def delta(k,a,b):return at(k,b)-at(k,a)
    def inc60(t):return delta('earned',t-60,t) if t>=60 else None
    buys=[e for e in events if e['type']=='buy'];visits=[e for e in events if e['type']=='visit']
    quotes=[e for e in events if e['type']=='shelf']
    new=[e for e in events if e['type']=='new_content'];cohort=[e for e in events if e['type']=='cohort']
    levels=[e['t'] for e in events if e['type']=='level' for _ in range(e['to']-e['from'])]
    level_gap=list(zip(levels,np.diff([0]+levels)))
    rankmax=max((max(s['forge']['ranks'].values()) for s in samples if s['forge']),default=0)
    novelty=[(e['t'],e['id']) for e in new]
    tactical=[e for e in events if e['type']=='contract_offer']
    boss=[(e['t'],e['id'],e['type']) for e in events if e['type'] in ['boss_spawn','boss_kill']]
    runs.append({**tag,'main_matrix':int(work),'hunter':m['hunter'],'t':tend,'reason':m['reason'],'cause':m['lastHit'] if m['reason']=='death' else '', 'lv':m['lv'],'kills':m['kills'],'earned':m['earned'],'spent':m['spent'],'coins':m['coins'],'buys':len(buys),'counter':m['buys'],'rolls':m['rolls'],'forgeBuy':m['forgePaid'],'forgeCore':m['forgeCore'],'maxForgeRank':rankmax,'screenPeak10Hz':m['maxVisible'],'speed':m['measuredSpeed'],'samples':m['samples'],'events':m['events'],'lastStockBuy':buys[-1]['t'] if buys else None,'lastNew':new[-1]['t'] if new else None,'wall':m['wall'],'sampleHash':m['sampleHash'],'eventHash':m['eventHash']})
    qadata.append({**tag,'maxSampleGap':max(np.diff(tt)),'walletCheck':True,'hashCheck':True})
    pools={};tickpaths={}
    for e in events:
        if e['type'] in ['new_content','boss_spawn','boss_kill','contract_offer','contract_end','clear','end','choice','evolution']:
            events_out.append({**tag,**{k:v for k,v in e.items() if k not in ('options','pre','post','benchBefore','benchAfter')}})
    for e in buys:
        before,after=e['pre'],e['post'];p=e['price']
        purchase.append({**tag,'t':e['t'],'item':e['id'],'price':p,'mainSheetPerCoin':(after['power']-before['power'])/p,'maxHPPerCoin':(after['maxHp']-before['maxHp'])/p,'regenPerCoin':(after['regen']-before['regen'])/p,'armorPerCoin':(after['armor']-before['armor'])/p})
    def window(a,b):
        b=min(b,tend)
        if b-a<.005:return None
        dt=b-a
        start=np.searchsorted(tt,a,side='right');end=np.searchsorted(tt,b,side='right')
        sub=samples[start:end]; last=samples[end-1]
        def belongs(t):return a<t<=b or a==t==0
        vs=[e for e in visits if belongs(e['t'])]; bs=[e for e in buys if belongs(e['t'])]
        cs=[e for e in cohort if belongs(e['at'])]; fresh=[t for t,_ in novelty if belongs(t)]
        ins=delta('earned',a,b);spend=delta('spent',a,b);hp=delta('hpLost',a,b)
        shopP=[];ratios=[];zero=0
        for e in quotes:
            if not belongs(e['t']):continue
            price=med([o['price'] for o in e['offers'] if o and not o['id'].startswith('forge/')])
            if price is None:continue
            shopP.append(price);flow=inc60(e['t'])
            if flow is None:continue
            if flow>0:ratios.append(price/flow)
            else:zero+=1
        fg=[s for s in sub if s['forge']]
        def deepest(s):return max(s['forge']['p'])
        forge_ratio=[deepest(s)/inc60(s['t']) for s in fg if (inc60(s['t']) or 0)>0]
        phase_secs=np.diff(np.r_[a,tt[start:end]])
        if len(phase_secs):phase_secs[-1]+=b-tt[end-1]
        else:phase_secs=np.array([])
        low=sum(float(w)*(s['hp']<=.3*s['maxHP']) for w,s in zip(phase_secs,sub))
        pool_empty=sum(float(w)*(s['legal']==0) for w,s in zip(phase_secs,sub))
        amb={v['id'] for v in bs}
        route_types=set().union(*(s['types'].keys() for s in sub)) if sub else set()
        top1=[]
        for s in sub:
            ts=s['types'];top1.append('+'.join(sorted(sorted(ts,key=lambda k:(-ts[k],k))[:2])))
        streaks=[len(list(group)) for k,group in itertools.groupby(top1) if k]
        contract_end=[e for e in events if e['type']=='contract_end' and belongs(e['t'])]
        select=[e for e in tactical if belongs(e['t'])]
        result=dict(a=a,b=b,minutes=dt/60,level=last['lv'],coins=last['coins'],need=last['need'],
          upgrades=sum(belongs(t) for t in levels),upGap=med(v for t,v in level_gap if belongs(t)),
          income=ins*60/dt,spend=spend*60/dt,spendIncome=spend/ins if ins>0 else None,kpm=delta('kills',a,b)*60/dt,
          dps=delta('actual',a,b)/dt,mainDps=delta('main',a,b)/dt,pressure=delta('spawnHP',a,b)/dt,
          sheet=last['sheet'],sheetSlope=delta('sheet',a,b)*60/dt,spawnPerS=delta('spawnN',a,b)/dt,
          hpMean=med(s['enemyHP'] for s in sub),dmgMean=med(s['enemyDamage'] for s in sub),spdMean=med(s['enemySpeed'] for s in sub),
          hpLossPM=hp*60/dt,hitsPM=delta('hits',a,b)*60/dt,lowFraction=low/dt,hpFraction=last['hp']/last['maxHP'],
          goldPerHp=ins/hp if hp>0 else None,coinPerK=ins/max(1,delta('kills',a,b)),goldXPShare=delta('goldXP',a,b)/delta('orbXP',a,b) if delta('orbXP',a,b)>0 else None,
          levelGold=delta('levelCoins',a,b),pickupGold=delta('orbCoins',a,b),regenAndHeal=delta('healed',a,b)/dt,lifeHeal=delta('lifeHeal',a,b)/dt,
          buys=len(bs),visits=len(vs),visits2=sum(e['eff']>=2 for e in vs),multiPM=sum(e['eff']>=2 for e in vs)*60/dt,
          effVisit=med(e['eff'] for e in vs),effTime=med(s['eff'] for s in sub),effMean=float(np.mean([e['eff'] for e in vs])) if vs else None,
          poolEmpty=pool_empty/dt,rerolls=sum(e['type']=='reroll' and belongs(e['t']) for e in events),
          passed=sum(e['passed'] for e in vs),rejected=sum(e['rejected'] for e in vs),
          paidPrice=med(e['price'] for e in bs),shelfPrice=med(shopP),ratio=med(ratios),quotes=len(shopP),validRatio=len(ratios),zeroIncomeQuotes=zero,
          forgePrice=med(deepest(s) for s in fg),forgeRatio=med(forge_ratio),forgeCore=sum(e['type']=='forge_core' and belongs(e['t']) for e in events),
          screenPeak=max((s['screenMax'] for s in sub),default=0),screenAvg=med(s['screen'] for s in sub),
          cohortCount=len(cs),cohortCens=sum(not x['clear'] for x in cs),t80=km(cs),newCount=len(fresh),maxNewGap=max(np.diff([a]+fresh+[b])),
          repeatBuys=len(bs)-len(amb),consecutiveBuy=sum(x['id']==y['id'] for x,y in zip(bs,bs[1:])),typeCount=len(route_types),topPairMax=max(streaks,default=0),
          offerContracts=len(select),takeContracts=sum(e['risk'] for e in select),wins=sum(e['win'] for e in contract_end),contractGold=sum(e['pay'] for e in contract_end),
          bossSecs=sum(float(w)*bool(s['boss']) for w,s in zip(phase_secs,sub)),lastWeapons='|'.join(last['weapons']),lastHP=last['hp'],lastMaxHP=last['maxHP'])
        result['actualToHP']=result['dps']/result['hpMean'] if result['hpMean'] else None
        # Each nonzero 30 s cell supplies one point to a log-slope. Zero-spawn rests are
        # separately visible in the pressure series and never interpreted as log(1).
        cells=np.arange(a+30,b+.001,30)
        for name,values in [('powerLog2PM',[at('sheet',x) for x in cells]),
                            ('loadLog2PM',[delta('spawnHP',x-30,x)/30 for x in cells])]:
            pairs=[(x/60,np.log2(y)) for x,y in zip(cells,values) if y>0]
            result[name]=float(np.polyfit(*zip(*pairs),1)[0]) if len(pairs)>=2 else None
        result['contractNet']=sum(e['pay']-e.get('fee',0) for e in contract_end)
        result['tacticBuys']=sum(e['id'].startswith('tactic/') for e in bs)
        result['newPerMin']=len(fresh)*60/dt
        return result
    for a,b in STAGES:
        result=window(a,b)
        if result:periods.append({**tag,'stageBand':str(a//60)+'-'+str(b//60),**result})
    series=[]
    for a in range(0,int(np.ceil(tend)),60):
        res=window(a,a+60)
        if not res:continue
        minutes.append({**tag,**res})
        if res['minutes']>=.99:
            sub=[s for s in samples[np.searchsorted(tt,a,side='right'):np.searchsorted(tt,a+60,side='right')]]
            hostile=set().union(*(s['types'].keys() for s in sub))
            wp={x.split('@')[0] for x in sub[-1]['weapons']}; shop={e['id'] for e in buys if a<=e['t']<a+60}
            tickpaths[a]=(hostile,wp,shop)
        series.append([round(res[k],4) if isinstance(res[k],(float,np.floating)) and np.isfinite(res[k]) else res[k] for k in
           ['b','dps','mainDps','pressure','sheet','income','spend','coins','shelfPrice','ratio','forgePrice','forgeRatio','effMean','multiPM','poolEmpty','hpLossPM','lowFraction','t80','newCount','kpm','screenPeak','level','upGap','offerContracts','wins']])
    # Windows cut directly at rules and chapter reset boundaries.
    for a,b in [(0,60),(60,120),(120,180),(180,240),(240,258),(258,300),(240,300),(300,360),(360,420),(540,600),(600,660),(840,900),(900,960),(1740,1800),(1800,1860),(2460,2520),(2520,2580)]:
        z=window(a,b)
        if z:breaks.append({**tag,**z})
    paths[m['runId']]=(tag,tickpaths)
    if work:dash[m['runId']]={'m':{**tag,'reason':m['reason'],'t':tend},'s':series,
                'boss':[[round(t/60,2),name] for t,name,kind in boss if kind=='boss_spawn']}
for (ida,(a,ka)),(idb,(b,kb)) in itertools.combinations(paths.items(),2):
    if a['profile']!=b['profile'] or a['mode']!=b['mode'] or a['pilot']!=b['pilot'] or a['batch']!=240 or b['batch']!=240:continue
    for low,high in STAGES:
        overlap=sorted(t for t in ka.keys()&kb.keys() if low<=t<high)
        if not overlap:continue
        sim=[med(jaccard(ka[t][idx],kb[t][idx]) for t in overlap) for idx in range(3)]
        similar.append(dict(left=ida,right=idb,profile=a['profile'],mode=a['mode'],pilot=a['pilot'],stageBand=f'{low//60}-{high//60}',overlap=len(overlap),
            fixedStrategy=a['strategy']==b['strategy'],fixedSeed=a['seed']==b['seed'],enemyJ=sim[0],weaponJ=sim[1],buyJ=sim[2]))
for r in runs:
    if r['batch']==240:continue
    ref=next((s for s in runs if s['batch']==240 and s['strategy']==r['strategy'] and s['pilot']==r['pilot'] and s['mode']==r['mode'] and s['profile']==r['profile'] and s['seed']==r['seed']),None)
    if ref:controls.append(dict(fast=ref['run'],other=r['run'],sampleMatch=ref['sampleHash']==r['sampleHash'],eventMatch=ref['eventHash']==r['eventHash'],speed240=ref['speed'],speedOther=r['speed']))
for name,data in [('runs.csv',runs),('stages.csv',periods),('minutes.csv',minutes),('breakpoints.csv',breaks),('purchases.csv',purchase),('similarity.csv',similar),('events-index.csv',events_out),('integrity.csv',qadata),('replay.csv',controls)]:
    write_csv(name,data)
benches=[]
for p in sorted(RAW.glob('bench-*.jsonl')):benches+=jsonl(p)
for e in benches:
    e['reference800hpSecondsSavedPerCoin']=800*(1/e['before']-1/e['after'])/e['price'] if min(e['before'],e['after'])>0 else None
write_csv('bench.csv',benches)
(OUT/'dashboard.json').write_text(json.dumps(dash,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf8')
print(len(runs),'runs',sum(r['samples'] for r in runs),'rows',sum(r['events'] for r in runs),'events',len(benches),'panels',controls)

