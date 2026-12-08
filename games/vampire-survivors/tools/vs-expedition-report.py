"""Rebuild the expedition charts from browser evidence. Usage: python tools/vs-expedition-report.py RAW [--baseline-replay DIR]"""
from pathlib import Path
from collections import Counter
from itertools import combinations
from bisect import bisect_right
import argparse, hashlib, json, statistics, zipfile
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager, ticker

GAME = Path(__file__).resolve().parents[1]
ARCHIVE = GAME / "review/2026-12-06/data"
OUT = GAME / "review/2026-12-07"
DATA = OUT / "data"
SEEDS = dict(zip("ABCDE",range(61101,61106)))
FIELDS = ["seconds.jsonl","events.jsonl","lifetimes.jsonl","screen-cohorts.jsonl"]
def read(file):
    return [json.loads(line) for line in file.read_text(encoding="utf8").splitlines() if line]
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def med(seq):
    a=[x for x in seq if x is not None and np.isfinite(x)]
    return statistics.median(a) if a else None
def km(hist,p):
    bins=Counter()
    for interval in hist:
        for dt,d,c in interval:
            bins[dt,0]+=d; bins[dt,1]+=c
    n=sum(bins.values())
    survival=1
    for dt in sorted({k[0] for k in bins}):
        survival*=1-bins[dt,0]/n
        if survival<=1-p+1e-12:return dt/60
        n-=bins[dt,0]+bins[dt,1]
    return None
def timing(co,life,a,b):
    frames=[s for s in co if a<=s["at"]<b]
    good=[s for s in frames if s["n"]>=8]
    def group(kind):return [s for s in life if s["kind"]==kind and a<=s["minute"]*60<b]
    birth,entry=group("birth"),group("entry")
    deaths=sum(s["deaths"] for s in birth); off=sum(s["off"] for s in birth)
    return dict(eligible=len(good),snapshots=len(frames),empty=sum(s["n"]==0 for s in frames),small=sum(0<s["n"]<8 for s in frames),
                censored=sum(not s["clear"] for s in good),cohortT80=km([[(s["frames"],int(s["clear"]),int(not s["clear"]))] for s in good],.5),
                entryP80=km([s["hist"] for s in entry],.8) if sum(s["n"] for s in entry)>=8 else None,
                born=sum(s["n"] for s in birth),deaths=deaths,off=off,offFraction=off/deaths if deaths else None)
def stamps(a,b,events):
    return [e for e in events if a<e["t"]<=b or e["t"]==a==0]
def fold(start,end,ss,times,events,co,life):
    a,b=start,end
    def at(t):return ss[max(0,bisect_right(times,t)-1)]
    def delta(k):return at(b)[k]-at(a)[k]
    dt=b-a; span=dt/60
    rows=ss[bisect_right(times,a):bisect_right(times,b)]
    ev=stamps(a,b,events)
    def of(k):return [e for e in ev if e["type"]==k]
    visits=of("visit");buys=of("buy");shelves=of("shelf");quotes=[];ratios=[];forge_ratios=[];forge_prices=[];zero=0
    def income60(t):return (at(t)["earned"]-at(max(0,t-60))["earned"])*60/min(60,t) if t>0 else 0
    for e in shelves:
        q=med(o["price"] for o in e["offers"] if o and not o["id"].startswith("forge/"))
        if q is None:continue
        quotes.append(q)
        flow=income60(e["t"])
        if flow>0:ratios.append(q/flow)
        else:zero+=1
    for row in rows:
        if row["forge"]:
            q=max(row["forge"]["p"]);forge_prices.append(q)
            flow=income60(row["t"])
            if flow>0:forge_ratios.append(q/flow)
    # Novelty is the first distinct type ever encountered in this run. The stage tails count too.
    new=[e["t"] for e in of("new_content")]
    inc=delta("earned")/span;load=delta("spawnHP")/dt;dps=delta("actual")/dt
    relevant=[e for e in ev if e["type"] in ["supply","buy","forge_buy","forge_core","choice","route_start"]]
    costs=[(e["post"]["power"]-e["pre"]["power"])/e["price"] for e in buys if e["price"]>0]
    cuts=np.arange(a,b,30).tolist()+[b]
    power=[];load_points=[]
    for x,y in zip(cuts,cuts[1:]):
        if y-x<8:continue
        power.append(((x+y)/120,at((x+y)/2)["sheet"]))
        load_points.append(((x+y)/120,(at(y)["spawnHP"]-at(x)["spawnHP"])/(y-x)))
    def log_slope(points):
        positive=[(t,v) for t,v in points if v>0]
        return float(np.polyfit([x for x,y in positive],np.log2([y for x,y in positive]),1)[0]) if len(positive)>1 else None
    choices=[e["id"] for e in buys]
    mix=[tuple(sorted((t for t in r["types"] if t),key=lambda t:(-r["types"][t],t))[:2]) for r in rows]
    longest=streak=0;prev=None
    for pair in mix:
        streak=streak+1 if pair and pair==prev else int(bool(pair))
        longest=max(longest,streak);prev=pair
    return dict(startMin=a/60,endMin=b/60,exposureSec=dt,earnedPM=inc,spendPM=delta("spent")/span,
        spendIncome=delta("spent")/delta("earned") if delta("earned") else None,price=med(quotes),priceMinutes=med(ratios),
        quotes=len(quotes),pricedRatios=len(ratios),zeroFlow=zero,forgePrice=med(forge_prices),forgeMinutes=med(forge_ratios),
        boltLog2PM=log_slope(power),loadLog2PM=log_slope(load_points),longestTopPairSeconds=longest,
        consecutiveSameBuy=sum(x==y for x,y in zip(choices,choices[1:])),dps=dps,mainDps=delta("main")/dt,pressure=load,dpsToPressure=dps/load if load else None,
        spawnPM=delta("spawnN")/span,hpMean=med(r["enemyHP"] for r in rows),speed=med(r["enemySpeed"] for r in rows),
        damage=med(r["enemyDamage"] for r in rows),killsPM=delta("kills")/span,hitsPM=delta("hits")/span,hpLostPM=delta("hpLost")/span,
        lowPct=np.mean([r["hp"]<=.3*r["maxHP"] for r in rows]) if rows else None,
        maxScreen=max((r["screenMax"] for r in rows),default=0),goldXP=delta("goldXP"),orbXP=delta("orbXP"),pickupGold=delta("orbCoins"),
        shopChoices=med(e["eff"] for e in visits),shopMultiplePM=sum(e["eff"]>=2 for e in visits)/span,shopVisits=len(visits),
        shelfEmptyPct=np.mean([r["legal"]==0 for r in rows]) if rows else None,acceptedPM=len(relevant)/span,
        paidActions=len(relevant),paidStock=len(buys),supplyBuys=len(of("supply")),routes=len(of("route_offer")),acceptedRoutes=len(of("route_start")),
        routeFees=sum(e["fee"] for e in of("route_start")),prePostBoltPerGold=med(costs),upgrades=delta("lv"),secPerLevel=dt/delta("lv") if delta("lv") else None,
        endWallet=at(b)["coins"],endLevel=at(b)["lv"],newKinds=len(new),maxNewGap=max(np.diff([a]+new+[b])),vanguard=len(of("vanguard_action")),
        lantern=len(of("lantern")),**timing(co,life,a,b))
def csv(name,rows):
    df=pd.DataFrame(rows);df.to_csv(DATA/(name+".csv"),index=False,encoding="utf-8-sig",float_format="%.6f")
    return df
def configure_plot():
    for font in ["C:/Windows/Fonts/msyh.ttc","/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"]:
        if Path(font).exists():
            font_manager.fontManager.addfont(font)
            plt.rcParams["font.family"]=font_manager.FontProperties(fname=font).get_name();break
    plt.rcParams.update({"axes.unicode_minus":False,"figure.facecolor":"#fbfaf7","axes.facecolor":"#fbfaf7",
                         "axes.spines.top":False,"axes.spines.right":False,"axes.edgecolor":"#c5c3bf","axes.labelcolor":"#333537","font.size":10})
def chart(mins,old,timing_old):
    configure_plot()
    colors=dict(zip("ABCDE",["#286ab0","#a26722","#247c70","#685ba1","#bd505a"]))
    new=mins[(mins.group=="matrix")&(mins["mode"]=="campaign")&(mins.pilot=="route")]
    old=old[(old.profile=="old")&(old["mode"]=="campaign")&(old.pilot=="route")&(old.batch==240)].copy()
    timing_old=timing_old[(timing_old.profile=="old")&(timing_old["mode"]=="campaign")&(timing_old.pilot=="route")].copy()
    old["minute"]=np.floor(old.a/60).astype(int)+1;timing_old["minute"]=timing_old.a.astype(int)+1
    new=new.assign(minute=np.floor(new.startMin).astype(int)+1)
    fig,ax=plt.subplots(2,2,figsize=(13.2,7.7),height_ratios=[3,1.15],sharex="col")
    for i,(df,label,xmax) in enumerate([(timing_old,"原版 · 54 分钟",54),(new,"夜幕远征 · 26 分钟",26)]):
        full=np.arange(1,xmax+1);top=ax[0,i];bottom=ax[1,i]
        for st,color in colors.items():
            curve=df[df.strategy==st].set_index("minute").cohortT80.reindex(full)
            top.plot(full,curve,color=color,lw=1,alpha=.66,marker=".",markersize=3,label=st)
        medians=df.groupby("minute").cohortT80.median().reindex(full)
        top.plot(full,medians,color="#1d2630",lw=2,marker="o",markersize=2.6,label="盘间中位")
        top.set_title(label,loc="left",fontweight="bold");top.set_yscale("log");top.set_ylim(.08,800)
        top.set_yticks([.1,.3,1,3,10,30,100,300]);top.yaxis.set_major_formatter(ticker.FormatStrFormatter("%g"));top.grid(axis="y",alpha=.28)
        counts=df.groupby("minute").cohortT80.count().reindex(full,fill_value=0);alive=df.groupby("minute").size().reindex(full,fill_value=0)
        bottom.bar(full,alive,color="#dedbd5",width=.88,label="到达该分钟");bottom.bar(full,counts,color="#558981",width=.65,label="能估计 T80")
        bottom.set_ylim(0,5.6);bottom.set_yticks([0,1,3,5]);bottom.set_xlabel("局内分钟");bottom.set_xlim(.5,xmax+.5)
        for boundary in ([15,30,42] if i==0 else [6,12,19]):
            top.axvline(boundary+.5,color="#89867d",ls=":",lw=.8);bottom.axvline(boundary+.5,color="#89867d",ls=":",lw=.8)
    ax[0,0].set_ylabel("清掉八成敌群（秒，对数刻度）");ax[1,0].set_ylabel("对局数")
    ax[0,0].legend(fontsize=8,ncol=3,loc="upper right");ax[1,1].legend(loc="lower left",fontsize=8,ncol=2)
    fig.suptitle("同一批可见敌人，多久清掉八成？",x=.075,ha="left",fontsize=20,fontweight="bold")
    fig.text(.075,.014,"每 15 秒固定当时屏内非首领。仅计 ≥8 名的组，未达阈值按右删失处理。折线缺口表示无法估计。两图横轴按各自实机时长。",fontsize=10)
    fig.tight_layout(rect=[.025,.045,.99,.94]);fig.savefig(OUT/"clearance.png",dpi=145);plt.close(fig)
    fig,axes=plt.subplots(2,2,figsize=(13,7.4))
    for q,r,title,units,log in [("income","earnedPM","每分钟实际金币收入","金 / 分",True),("shelfPrice","price","常规货架报价","金",False),("ratio","priceMinutes","一次常规报价折合的收入时间","分钟",True),("multiPM","shopMultiplePM","有至少两类有效强化的进店次数","次 / 分",False)]:
        a=axes.flat[["income","shelfPrice","ratio","multiPM"].index(q)]
        for d,col,label,color,limit in [(old,q,"原版","#657596",54),(new,r,"夜幕远征","#197c70",26)]:
            seq=d.groupby("minute")[col].median().reindex(range(1,limit+1))
            if log:seq=seq.where(seq>0)
            a.plot(seq.index,seq,color=color,label=label,lw=1.8,marker=".",markersize=3)
        if log:a.set_yscale("log")
        a.set_title(title,loc="left");a.set_xlabel("局内分钟");a.set_ylabel(units);a.grid(axis="y",alpha=.25)
    axes[0,0].legend();fig.suptitle("货架和现金流",x=.078,ha="left",fontsize=20,fontweight="bold")
    fig.text(.078,.012,"五策略，先逐盘再取中位。常规报价取有货时的货架中位，不含补给和锻炉。无报价保留缺口；右下只统计常规强化。",fontsize=10)
    fig.tight_layout(rect=[.025,.04,.99,.93]);fig.savefig(OUT/"economy.png",dpi=145);plt.close(fig)
def main():
    parser=argparse.ArgumentParser();parser.add_argument("raw",type=Path);parser.add_argument("--baseline-replay",type=Path)
    opt=parser.parse_args();DATA.mkdir(parents=True,exist_ok=True)
    totals=[];minute=[];bands=[];purchases=[];risk=[];routes={};replays={};hashes={};routeRows=[];oldRuns=pd.read_csv(ARCHIVE/"runs.csv")
    for path in sorted(opt.raw.glob("*/run.json")):
        folder=path.parent;m=json.loads(path.read_text(encoding="utf8"));assert not m["cheated"] and m["step"]==1/60 and m["speed"]>1
        streams=[folder/name for name in FIELDS];ss,ev,life,co=map(read,streams);times=[r["t"] for r in ss]
        assert digest(streams[0])==m["sampleHash"] and digest(streams[1])==m["eventHash"]
        assert len(ss)==m["samples"] and len(ev)==m["events"] and max(np.diff(times))<=1.001
        assert ev[0]["initialCoins"]+m["earned"]-m["spent"]==m["coins"] and ss[-1]["orbXP"]>0 and ss[-1]["orbCoins"]>0
        for f,h in m["sourceHashes"].items():
            if f not in hashes:hashes[f]=digest(GAME/f)
            assert h==hashes[f],(folder.name,f,"source drift")
        replays[folder.name]=[digest(p) for p in streams]
        grp="batch" if m["batch"]!=240 else "surge" if m["challenge"]=="surge" else "seed" if SEEDS[m["id"]]!=m["seed"] else "matrix"
        tag=dict(run=folder.name,group=grp,mode=m["mode"],pilot=m["pilot"],strategy=m["id"],seed=m["seed"])
        for i in range(int(np.ceil(m["t"]/60))):
            a=i*60;b=min(m["t"],a+60)
            if b>a:minute.append({**tag,**fold(a,b,ss,times,ev,co,life)})
        for a,b in [(0,5),(2,3),(5,10),(10,15),(12,19),(15,19),(19,26),(26,35)]:
            a*=60;b=min(m["t"],b*60)
            if b>a:bands.append({**tag,**fold(a,b,ss,times,ev,co,life)})
        buys=[e for e in ev if e["type"]=="buy"];last=ss[-1]
        shelfs=[e for e in ev if e["type"]=="shelf"];boss=[e for e in ev if e["type"]=="boss_spawn"]
        first=boss[0] if boss else None;kills=[e for e in ev if first and e["type"]=="boss_kill" and e["id"]==first["id"] and e["uid"]==first["uid"] and e["t"]>=first["t"]]
        totals.append({**tag,**{k:m[k] for k in ["hunter","challenge","batch","step","wall","speed","t","reason","lastHit","chapter","lv","kills","earned","spent","coins","routes","done","failed","skipped","flares","actions","samples","events","sampleHash","eventHash","forgeCore","forgePaid"]},
                       "stockBuys":len(buys),"lastStockBuy":buys[-1]["t"] if buys else None,"orbCoins":last["orbCoins"],"orbXP":last["orbXP"],"levelCoins":last["levelCoins"],"firstBossTTK":kills[0]["t"]-first["t"] if kills else None})
        for e in [e for e in ev if e["type"] in ("buy","forge_buy","forge_core")]:
            price=e.get("price",0);row={**tag,"at":e["t"],"kind":e["type"],"item":e["id"],"price":price}
            for k in ["power","maxHp","regen","armor","steal"]:
                row[k+"PerGold"]=(e["post"][k]-e["pre"][k])/price if price else None
            purchases.append(row)
        pending=None;done=failed=0
        for e in ev:
            if e["type"]=="route_start":pending=e
            if e["type"]=="route_end":
                if pending:
                    success=e["done"]>done
                    start=pending["t"];end=e["t"]
                    prior=ss[max(0,bisect_right(times,start)-1)];after=ss[max(0,bisect_right(times,end)-1)]
                    risk.append({**tag,"kind":pending["id"],"start":start,"end":end,"success":int(success),"fee":pending["fee"],
                        "reward":pending["reward"] if success else 0,"net":(pending["reward"] if success else 0)-pending["fee"],
                        "hpLostDuring":after["hpLost"]-prior["hpLost"]})
                    pending=None
                done,failed=e["done"],e["failed"]
            if e["type"].startswith("route_"):routeRows.append({**tag,**e})
        if tag["strategy"]=="C" and tag["mode"]=="campaign" and tag["pilot"]=="route" and grp in ("matrix","seed"):
            routes[tag["seed"]]=[[tuple(e["choices"]) for e in ev if e["type"]=="route_offer" and a<=e["t"]<b] for a,b in [(0,360),(360,720),(720,1140),(1140,1560)]]
    summary=csv("runs",totals);mins=csv("minutes",minute);csv("stages",bands);csv("marginal",purchases);csv("route-events",routeRows)
    assert summary.group.value_counts().to_dict()=={"matrix":15,"surge":5,"seed":4,"batch":1}
    basekey="campaign-route-C-61103-";assert replays[basekey+"60"]==replays[basekey+"240"]
    assert len(routes)==5
    sim=[]
    for (sa,aa),(sb,bb) in combinations(sorted(routes.items()),2):
        for i,(a,b) in enumerate(zip(aa,bb),1):
            n=min(len(a),len(b))
            if n:sim.append(dict(seedA=sa,seedB=sb,chapter=i,matched=n,offersA=len(a),offersB=len(b),
                                 riskSame=sum(set(x)==set(y) for x,y in zip(a,b))/n,orderedSame=sum(x==y for x,y in zip(a,b))/n))
    csv("seed-pairs",sim);csv("risk",risk)
    bench=read(opt.raw/"bench.jsonl");csv("bench",bench)
    assert len(set(x["run"] for x in bench))==5
    old=oldRuns[(oldRuns.profile=="old")&(oldRuns.main_matrix==1)]
    joined=summary[summary.group=="matrix"].merge(old,on=["mode","pilot","strategy","seed"],suffixes=("New","Old"))
    assert len(joined)==15
    csv("paired",joined[["mode","pilot","strategy","seed"]+[k+s for k in ["t","reason","earned","spent","coins","lv","kills","speed"] for s in ["Old","New"]]])
    legacy=[]
    if opt.baseline_replay:
        for p in sorted(opt.baseline_replay.glob("*/run.json")):
            m=json.loads(p.read_text(encoding="utf8"));r=old[old.run==m["runId"]].iloc[0]
            for k in ["sampleHash","eventHash"]:assert m[k]==r[k],(p.parent.name,k)
            legacy.append(dict(run=m["runId"],speed=m["measuredSpeed"],sampleHash=m["sampleHash"],eventHash=m["eventHash"]))
        assert len(legacy)==5
    manifest=dict(runs=len(summary),baselineReplay=legacy,purchasePanels=len(bench),matchingBatchStreams=FIELDS,sourceHashes=hashes,seconds=int(summary.samples.sum()),
                  events=int(summary.events.sum()),rawSha256={k:dict(zip(FIELDS,v)) for k,v in replays.items()})
    (DATA/"verification.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf8")
    metrics=["endMin","cohortT80","entryP80","dps","pressure","earnedPM","priceMinutes","acceptedPM","eligible","snapshots"]
    series={name:json.loads(group[metrics].to_json(orient="values",double_precision=4)) for name,group in mins.groupby("run")}
    selection=["run","group","mode","pilot","strategy","seed","reason","t","lv","kills","coins","done","routes"]
    payload=json.dumps(dict(series=series,runs=json.loads(summary[selection].to_json(orient="records"))),ensure_ascii=False,separators=(",",":"),allow_nan=False)
    template=(OUT/"view.template.html").read_text(encoding="utf8")
    (OUT/"index.html").write_text(template.replace("__PAYLOAD__",payload),encoding="utf8")
    chart(mins,pd.read_csv(ARCHIVE/"minutes.csv"),pd.read_csv(ARCHIVE/"timing-minutes.csv"))
    with zipfile.ZipFile(DATA/"raw-runs.zip","w",compression=zipfile.ZIP_DEFLATED,compresslevel=7) as out:
        for folder in replays:
            for name in FIELDS+["run.json"]:out.write(opt.raw/folder/name,folder+"/"+name)
        out.write(DATA/"verification.json","verification.json")
        out.write(opt.raw/"bench.jsonl","bench.jsonl")
    print(len(summary),"verified runs,",manifest["seconds"],"samples,",manifest["events"],"events")
if __name__=="__main__":main()
