"""Verify paired browser replays and export the six-chapter balance review."""
import argparse
import csv
import hashlib
import json
import math
import runpy
import statistics
import zipfile
from collections import Counter
from pathlib import Path


GAME = Path(__file__).resolve().parents[1]
GROUPS = {"old-active": 6, "old-idle19": 6, "new-active": 6, "new-idle19": 6,
          "new-convoy-idle": 5, "new-shield-idle": 5, "endless-active": 5,
          "endless-idle20": 5, "endless-idle35": 2, "speed-control": 1,
          "fast": 1, "shelter": 1}
PAIR = {"old-idle19": "old-active", "new-idle19": "new-active",
        "new-convoy-idle": "new-active", "new-shield-idle": "new-active",
        "endless-idle20": "endless-active", "endless-idle35": "endless-active"}
LOGS = ("run.json", "seconds.jsonl", "events.jsonl", "lifetimes.jsonl", "screen-cohorts.jsonl")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def records(path):
    with path.open(encoding="utf8") as stream:
        return [json.loads(line) for line in stream if line.strip()]


def save_csv(path, rows):
    with path.open("w", newline="", encoding="utf-8-sig") as out:
        writer = csv.DictWriter(out, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def same_prefix(idle, active, cut):
    counts = []
    for file in ["seconds.jsonl", "events.jsonl"]:
        a = [e for e in records(idle/file) if e["t"] < cut]
        b = [e for e in records(active/file) if e["t"] < cut]
        require(a == b, f"Matched prefix differs in {idle} {file} before {cut}")
        counts.append(len(a))
    return counts


def chart(out, rows):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib import font_manager
    for name in ["Microsoft YaHei", "Noto Sans CJK SC", "PingFang SC"]:
        if name in font_manager.get_font_names():
            plt.rcParams["font.family"] = name
            break
    plt.rcParams["axes.unicode_minus"] = False
    from matplotlib.lines import Line2D
    from matplotlib.patches import Patch
    grid = {(x["group"],x["id"],x["seed"]):x for x in rows}
    roster = [("A",61101,"输出"),("B",61102,"经济"),("C",61103,"均衡"),
              ("D",61104,"生存"),("C",61105,"均衡复测")]
    old, new, loss, field = "#617692", "#007c70", "#bd5148", "#c2903b"
    fig, (ax, bars) = plt.subplots(1,2,figsize=(12.6,4.85),gridspec_kw={"width_ratios":[1.45,1]})
    fig.subplots_adjust(top=.77,left=.125,right=.98,bottom=.27,wspace=.42)
    fig.suptitle("后半程松手后，战役会怎样结束？",x=.035,y=.98,ha="left",fontsize=19,fontweight="bold")
    fig.text(.035,.874,"每行是从营地开局的配对实机，两盘使用相同路线种子、角色与购物策略。",color="#465468",fontsize=11)
    for i,(role,seed,_) in enumerate(roster):
        for prefix,color,offset in [("old",old,.13),("new",new,-.13)]:
            rows2=[grid[prefix+"-"+p,role,seed] for p in ["idle19","active"]]
            xs=[r["end_s"]/60 for r in rows2]; y=i+offset
            ax.plot(xs,[y,y],color=color,alpha=.53,linewidth=2)
            for n,r in enumerate(rows2):
                marker="o" if n else ("D" if r["reason"]=="victory" else "x")
                ax.scatter(xs[n],y,marker=marker,color=color,s=80 if n==0 else 30,zorder=3,
                           facecolors="none" if marker=="D" else color,linewidths=1.7)
    ax.set_yticks(range(5),[f"{l}  {seed}" for _,seed,l in roster]);ax.invert_yaxis()
    ax.set_xlim(18.5,36);ax.set_xticks([19,22,26,30,34,36]);ax.set_xlabel("结算时的游戏分钟")
    ax.set_title("第 19 分钟松手，与继续操作配对",loc="left",fontsize=12,pad=13)
    ax.axvline(19,color="#555c65",ls=":",lw=1)
    ax.legend(handles=[Line2D([],[],color=old,label="旧四章"),Line2D([],[],color=new,label="新六章"),
                       Line2D([],[],color="#273344",marker="o",ls="",label="操作通关"),
                       Line2D([],[],color="#273344",marker="D",mfc="none",ls="",label="松手通关"),
                       Line2D([],[],color="#273344",marker="x",ls="",label="松手失败")],
              loc="upper left",bbox_to_anchor=(-.04,-.24),ncol=3,frameon=False,fontsize=8.5)
    cats=[("old-idle19","旧 · 19 分钟"),("new-idle19","新 · 19 分钟"),
          ("new-convoy-idle","新 · 护送章入场"),("new-shield-idle","新 · 终章举盾")]
    for j,(group,_) in enumerate(cats):
        cs=Counter(r["reason"] for r in rows if r["group"]==group and r["release_s"] is not None)
        left=0
        for key,color in [("victory",new),("deadline",field),("death",loss)]:
            count=cs[key]
            if count:
                bars.barh(j,count,left=left,color=color,height=.56)
                bars.text(left+count/2,j,str(count),ha="center",va="center",weight="bold",color="white")
            left+=count
    bars.set_yticks(range(4),[l for _,l in cats]);bars.invert_yaxis();bars.set_xticks(range(6))
    bars.set_xlabel("抵达该节点后松手的盘数");bars.set_xlim(0,5.1)
    bars.set_title("松手结局，每组 5 盘",loc="left",fontsize=12,pad=13)
    bars.legend(handles=[Patch(color=new,label="通关"),Patch(color=field,label="目标失守"),
                         Patch(color=loss,label="角色死亡")],loc="upper left",bbox_to_anchor=(-.03,-.24),
                ncol=3,frameon=False,fontsize=8.5)
    for panel in [ax,bars]:
        panel.spines[["top","right","left"]].set_visible(False)
        panel.spines["bottom"].set_color("#bbc4d0");panel.tick_params(length=0,pad=5)
        panel.grid(axis="x",color="#e3e8ed",lw=.8);panel.set_axisbelow(True)
    fig.text(.035,.025,"新手随机局在 15:06 阵亡，未到第 19 分钟。两张图均不把该局计入挂机分母。",fontsize=9,color="#465468")
    fig.savefig(out/"afk-comparison.png",dpi=145,facecolor="white");plt.close(fig)


def clearance(out, root, wins):
    import matplotlib.pyplot as plt
    km=runpy.run_path(str(GAME/"review/2026-12-07/diagnosis/analyze.py"))["km"]
    rows=[]
    for run in wins:
        name=f"campaign-route-{run['id']}-{run['seed']}-240"
        snapshots=records(root/"new-active"/name/"screen-cohorts.jsonl")
        for chapter in range(1,7):
            screen=[s for s in snapshots if s["stage"]==chapter]
            groups=[s for s in screen if s["n"]>=8]
            hist=[[(s["frames"],int(s["clear"]),int(not s["clear"]))] for s in groups]
            rows.append({"id":run["id"],"seed":run["seed"],"chapter":chapter,
                         "samples":len(screen),"eligible":len(groups),"censored":sum(not s["clear"] for s in groups),
                         "t80_median_s":km(hist,.5)})
    save_csv(out/"clearance-by-chapter.csv",rows)
    fig,(ax,base)=plt.subplots(2,1,figsize=(9.5,5.3),height_ratios=[3,1],sharex=True)
    fig.subplots_adjust(left=.11,right=.96,top=.82,bottom=.19,hspace=.18)
    fig.suptitle("固定敌群被清掉八成，需要多久？",x=.035,y=.98,ha="left",fontsize=18,fontweight="bold")
    fig.text(.035,.88,"六章持续操作的 5 盘。每 15 秒记录一次屏幕，至少 8 只普通敌人才成组。",color="#455569")
    for i,run in enumerate(wins):
        take=[r for r in rows if (r["id"],r["seed"])==(run["id"],run["seed"])]
        xv=[r["chapter"]+(i-2)*.056 for r in take]
        ax.scatter(xv,[r["t80_median_s"] if r["t80_median_s"] is not None else math.nan for r in take],
                   s=35,color="#8292ac",alpha=.7,label="单盘估计" if i==0 else None)
    med=[]
    for ch in range(1,7):
        part=[r for r in rows if r["chapter"]==ch]
        values=[r["t80_median_s"] for r in part if r["t80_median_s"] is not None]
        med.append(statistics.median(values) if values else math.nan)
        count=sum(r["eligible"] for r in part);denom=sum(r["samples"] for r in part)
        base.bar(ch,denom,color="#e0e7ec",width=.58);base.bar(ch,count,color="#467c83",width=.58)
        base.text(ch,denom+3,f"{count}/{denom}",ha="center",va="bottom",fontsize=9)
    ax.plot(range(1,7),med,color="#007c70",marker="o",label="盘间中位",zorder=3)
    ax.set_ylabel("T80（秒）");ax.set_ylim(bottom=0);ax.legend(loc="upper right",frameon=False,ncol=2)
    base.set_ylim(0,max(sum(r["samples"] for r in rows if r["chapter"]==c) for c in range(1,7))*1.4)
    base.set_ylabel("合格／全部\n屏幕取样");base.set_yticks([]);base.set_xticks(range(1,7),["荒野","深渊","霜钟","熔庭","雾渡","裂星"])
    for pane in [ax,base]:
        pane.spines[["right","top","left"]].set_visible(False);pane.spines["bottom"].set_color("#bec8d1")
        pane.tick_params(length=0,pad=5);pane.set_axisbelow(True)
    ax.grid(axis="y",color="#e4e9ed")
    fig.text(.035,.045,"同一批敌人跟到死亡或本章结束。未清够八成的组计入右删失，无法估计的点留空。",fontsize=9,color="#455569")
    fig.savefig(out/"clearance.png",dpi=145,facecolor="white");plt.close(fig)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("root",type=Path,help="Folder containing all 12 experiment groups")
    parser.add_argument("out",type=Path)
    parser.add_argument("--old-source",type=Path,help="Also verify the archived four-chapter source")
    args=parser.parse_args();root,out=args.root,args.out;out.mkdir(parents=True,exist_ok=True)
    runs,actions,pairs,meta=[],[],[],{}
    fingerprints={}
    pilot=digest(GAME/"tools/vs-field-run.cjs")
    for group,n in GROUPS.items():
        paths=sorted((root/group).glob("*/run.json"))
        require(len(paths)==n, f"{group}: expected {n} runs, got {len(paths)}")
        for path in paths:
            r=json.loads(path.read_text(encoding="utf8"));folder=path.parent
            require(r["pilotHash"]==pilot and not r["cheated"] and r["step"]==1/60,str(path))
            build="old" if group.startswith("old-") else "new"
            if build not in fingerprints:
                fingerprints[build]=r["sourceHashes"]
                source=args.old_source if build=="old" else GAME
                if source:
                    for file,checksum in r["sourceHashes"].items():
                        require(digest(source/file)==checksum,"Build changed: "+file)
            require(fingerprints[build]==r["sourceHashes"],str(path)+" inconsistent source")
            require(digest(folder/"seconds.jsonl")==r["sampleHash"] and
                    digest(folder/"events.jsonl")==r["eventHash"],str(path)+" log hash")
            samples=records(folder/"seconds.jsonl");events=records(folder/"events.jsonl")
            require(len(samples)==r["samples"] and len(events)==r["events"],str(path)+" row counts")
            initial=next(e["initialCoins"] for e in events if e["type"]=="start")
            require(all(v["coins"]==initial+v["earned"]-v["spent"] for v in samples),str(path)+" wallet")
            require(samples[0]["t"]==0 and abs(samples[-1]["t"]-r["t"])<.0011 and
                    all(0 <= b["t"]-a["t"] <= 1.02 for a,b in zip(samples,samples[1:])),str(path)+" sampling gap")
            release=next((e["t"] for e in events if e["type"]=="release_input"),None)
            if group in PAIR:
                anchor=root/PAIR[group]/folder.name
                cut=release if release is not None else math.inf
                seconds,prefix_events=same_prefix(folder,anchor,cut)
                require(all(e["type"] not in {"visit","buy","reroll","route_start","supply"}
                            for e in events if e["t"]>cut),str(path)+" idle input")
                pairs.append({"group":group,"run":folder.name,"release_s":release,
                              "equal_samples":seconds,"equal_events":prefix_events})
            steps=[e for e in events if e["type"]=="field_action"]
            for e in steps:
                actions.append({"group":group,"id":r["id"],"seed":r["seed"],"t_s":e["t"],
                                "chapter":e["chapter"],"kind":e["kind"],"action":e["action"],
                                "step":e["step"],"detail":e["detail"]})
            counts=Counter(e["action"] for e in steps)
            bosses=[e for e in events if e["type"]=="boss_kill"]
            last_wait=round(r["t"]-bosses[-1]["t"],3) if bosses and r["reason"]=="victory" else None
            exits={e["chapter"]:e["t"] for e in steps if e["action"]=="evacuate"}
            runs.append({"group":group,"id":r["id"],"seed":r["seed"],"mode":r["mode"],
                         "batch":r["batch"],"speed_x":round(r["speed"],2),"end_s":r["t"],
                         "release_s":release,"after_release_s":round(r["t"]-release,3) if release is not None else None,
                         "reason":r["reason"],"detail":r["detail"],"last_hit":r["lastHit"],
                         "chapter":r["chapter"],"level":r["lv"],"kills":r["kills"],"coins":r["coins"],
                         "earned":r["earned"],"spent":r["spent"],"shelf_buys":r["buys"],
                         "tactical_buys":sum(e["type"]=="supply" for e in events),
                         "field_tasks":counts["complete"],"bridge_open":counts["bridge_open"],
                         "tides_held":counts["tide_held"],"shields_broken":counts["shield_broken"],
                         "failures":counts["miss"],"c4_exit_s":exits.get(4),"c5_exit_s":exits.get(5),
                         "final_boss_to_result_s":last_wait,"samples":len(samples),"events":len(events)})
            meta[group,r["id"],r["seed"]]=r
    a=meta["new-active","C",61103];b=meta["speed-control","C",61103]
    require(a["sampleHash"]==b["sampleHash"] and a["eventHash"]==b["eventHash"],"60 vs 240 batch")
    for role,seed in [(r["id"],r["seed"]) for r in runs if r["group"]=="old-active"]:
        old=root/"old-active"/f"campaign-route-{role}-{seed}-240"
        new=root/"new-active"/old.name
        same_prefix(old,new,1140)
    for group,count in {"old-idle19":2,"new-idle19":0,"new-convoy-idle":0,"new-shield-idle":0}.items():
        rr=[r for r in runs if r["group"]==group and r["release_s"] is not None]
        require(len(rr)==5 and sum(r["reason"]=="victory" for r in rr)==count,group+" outcome changed")
    wins=[r for r in runs if r["group"]=="new-active" and r["reason"]=="victory"]
    require(len(wins)==5 and all((r["field_tasks"],r["bridge_open"],r["tides_held"],r["shields_broken"])==
                                 (11,2,6,2) for r in wins),"Campaign completion chain")
    save_csv(out/"runs.csv",runs);save_csv(out/"objectives.csv",actions);save_csv(out/"paired-prefix.csv",pairs)
    chart(out,runs)
    clearance(out,root,wins)
    with zipfile.ZipFile(out/"raw-runs.zip","w",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for group in GROUPS:
            for run in sorted((root/group).glob("*/run.json")):
                for name in LOGS:
                    f=run.parent/name;z.write(f,f.relative_to(root).as_posix())
    verified={"runs":len(runs),"samples":sum(r["samples"] for r in runs),"events":sum(r["events"] for r in runs),
              "pairedRuns":len(pairs),"newOldIdenticalBefore_s":1140,"batchPair":[60,240],
              "browser":a["browser"],"pilotSHA256":pilot,"sourceSHA256":fingerprints,
              "rawSHA256":digest(out/"raw-runs.zip")}
    (out/"verification.json").write_text(json.dumps(verified,indent=2,ensure_ascii=False),encoding="utf8")
    print(f"Verified {len(runs)} complete replays, {len(pairs)} paired prefixes, {verified['samples']} samples.")


if __name__=="__main__":
    main()
