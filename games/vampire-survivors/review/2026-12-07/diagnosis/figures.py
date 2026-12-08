"""Generate the two review figures from the checked CSV files."""
from pathlib import Path
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import PercentFormatter

D = Path(__file__).resolve().parent
plt.rcParams.update({"font.family":["Microsoft YaHei","DejaVu Sans"],"axes.unicode_minus":False,
                     "font.size":11,"axes.spines.top":False,"axes.spines.right":False,
                     "axes.edgecolor":"#bdcaca","xtick.color":"#34414b","ytick.color":"#34414b"})
ink, teal, orange, grey, blue = "#1e303e","#11746a","#b75329","#64747c","#355f95"
r=pd.read_csv(D/"runs.csv")
b=pd.read_csv(D/"bands.csv")
s=pd.read_csv(D/"bosses.csv")
m=r[r.group=="matrix"]
late=b[(b.group=="matrix")&(b.start==19)]
names={"A":"输出","B":"经济","C":"均衡","D":"生存","E":"随机"}
def title(ax,txt):
    ax.set_title(txt,loc="left",color=ink,fontweight="bold",fontsize=14,pad=13)
def stamp(t):
    n=round(t)
    return f"{n//60}:{n%60:02d}"
def canvas():
    fig,axes=plt.subplots(2,2,figsize=(13.1,8.9))
    fig.set_facecolor("#fbfcf9")
    for ax in axes.flatten(): ax.set_facecolor("#fbfcf9")
    fig.subplots_adjust(left=.091,right=.974,top=.83,bottom=.145,wspace=.32,hspace=.65)
    return fig,axes.flatten()
def heading(fig,head,sub):
    fig.text(.065,.961,head,color=ink,fontweight="bold",fontsize=23,va="top")
    fig.text(.066,.909,sub,color=grey,fontsize=11,va="top")
fig,(a,h,k,p)=canvas()
heading(fig,"五个种子，三处直接影响体验的断点","正式战役 25 盘。走位与进店、委托策略另做配对，拾荒赏金单独检验。")
title(a,"随机构筑 · 走位与进店同时改变结果")
for i,row in enumerate((("matrix","fast"),("steer","both"))):
    for j,group in enumerate(row):
        v=r[(r.group==group)&(r.strategy=="E")]
        wins=(v.result=="victory").sum()
        a.add_patch(plt.Rectangle((j-.48,i-.46),.96,.92,color=teal if wins else "#e3e9e7",lw=0))
        color="white" if wins else ink
        a.text(j,i+.09,f"{wins} / {len(v)} 通关",color=color,ha="center",fontsize=15,weight="bold")
        a.text(j,i-.18,"时长中位 "+stamp(v.t.median()),color=color,ha="center",fontsize=10)
a.set(xlim=(-.5,1.5),ylim=(-.5,1.5),xticks=[0,1],xticklabels=["每 24 秒进店","每 4 秒进店"],yticks=[0,1],yticklabels=["原走位","加强走位"])
a.spines[["left","bottom"]].set_visible(False);a.tick_params(length=0)
title(h,"末章 · 19 盘中的两种经济状态")
for mask,label,color,mark in [(late.salvageShare<1,"其他装备（14 盘）",blue,"o"),(late.salvageShare==1,"拾荒两件（5 盘）",orange,"D")]:
    v=late[mask]
    h.scatter(100*v.permEmpty,v.cash,color=color,alpha=.85,s=58,marker=mark,edgecolor="white",linewidth=.7,label=label)
h.set(xlabel="全局可买的永久强化为零的时间占比",ylabel="通关持有金币",xlim=(-4,105),ylim=(-135,2800))
h.xaxis.set_major_formatter(PercentFormatter(100));h.grid(axis="y",alpha=.18);h.legend(loc="upper left",frameon=False,fontsize=9)
title(k,"反事实 · 拾荒赏金与掉落共用预算")
pairs=m.merge(r[r.group=="budget"],on=["strategy","seed"],suffixes=("_before","_after")).sort_values(["strategy","seed"])
for i,(_,v) in enumerate(pairs.iterrows()):
    k.plot([v.cash_after,v.cash_before],[i,i],lw=2,color="#aebdb8")
    k.scatter(v.cash_before,i,s=60,color=orange,zorder=3,label="正式版" if i==0 else None)
    k.scatter(v.cash_after,i,s=48,color=teal,zorder=3,label="共用预算" if i==0 else None)
k.set_yticks(range(len(pairs)),[f"{v.strategy} · {v.seed}" for _,v in pairs.iterrows()])
k.invert_yaxis();k.set(xlabel="结算持有金币",xlim=(-100,2850));k.grid(axis="x",alpha=.18);k.legend(frameon=False,fontsize=9,ncol=2,loc="upper center",bbox_to_anchor=(.5,-.21))
title(p,"末章 · 首领倒下到结算还有多久")
tails=s[(s.group=="matrix")&(s.chapter==4)].wait
p.scatter(np.sort(tails),np.arange(len(tails)),color=teal,s=34)
p.axvline(tails.median(),color=orange,lw=1.6,ls="--")
p.text(tails.median()-.45,15.9,f"中位 {tails.median():.1f} 秒",color=orange,ha="right")
p.set(xlabel="终章首领阵亡至正式通关（秒）",ylabel="通关局，按等待时长排列",yticks=[0,9,18],yticklabels=["1","10","19"],xlim=(109,136),ylim=(-1,19))
p.grid(axis="x",alpha=.18)
fig.text(.066,.034,"每个点对应一盘。左下为按正式版结余选出的五个配对，限于该子样本。右下统计期间仍有敌人和行动。",color=grey)
fig.savefig(D/"diagnosis.png",dpi=145);plt.close(fig)

fig,(a,h,k,p)=canvas()
heading(fig,"清群速度、候选样本与无尽风险","固定同一批屏内非首领，每 15 秒取一批，至少 8 只。死亡或换章前未杀够八成的组按右删失处理。")
title(a,"战役 · 固定敌群 T80 的盘间中位")
bands=[0,2,3,6,12,19]; labels=["0–2","2–3","3–6","6–12","12–19","19–26"]
for col,id_,off in [(teal,"C",-.12),(orange,"E",.12)]:
    for i,start in enumerate(bands):
        v=b[(b.group=="matrix")&(b.strategy==id_)&(b.start==start)].t80.dropna()
        if len(v):
            a.plot([i+off]*2,[v.min(),v.max()],color=col,lw=2,alpha=.47)
            a.scatter(i+off,v.median(),color=col,s=45,zorder=3,label=names[id_] if i==0 else None)
a.set_yscale("log");a.set_yticks([1,3,10,30,100,300],["1","3","10","30","100","300"])
a.set(xticks=range(6),xticklabels=labels,xlabel="局内时段（分钟）",ylabel="秒 · 对数刻度")
a.grid(axis="y",alpha=.18);a.legend(frameon=False,fontsize=9,ncol=2)
title(h,"每段实际能估计 T80 的盘数")
for col,id_,off in [(teal,"C",-.17),(orange,"E",.17)]:
    counts=[]
    for start in bands:
        subset=b[(b.group=="matrix")&(b.strategy==id_)&(b.start==start)]
        counts.append(subset.t80.count())
    h.bar(np.arange(len(bands))+off,counts,width=.3,color=col,label=names[id_])
h.set(xticks=range(6),xticklabels=labels,xlabel="局内时段（分钟）",yticks=[0,1,2,3,4,5],ylim=(0,5.55),ylabel="五个种子中的盘数")
h.grid(axis="y",alpha=.15);h.legend(frameon=False,fontsize=9,ncol=2)
title(k,"无尽 · 原观测上限后还发生了什么")
for i,(_,v) in enumerate(r[r.group=="long"].sort_values("strategy").iterrows()):
    end=v.t/60
    k.hlines(i,0,end,color="#bbc9c8",lw=5)
    if v.result=="death": k.scatter(end,i,marker="x",s=70,color=orange,linewidth=2,zorder=3)
    else: k.scatter(end,i,marker="o",s=70,facecolor="none",edgecolor=teal,linewidth=2,zorder=3)
    k.text(end-1.5,i-.16,stamp(v.t),ha="right",color=ink,fontsize=9)
k.axvline(35,color=grey,ls=":",lw=1.8);k.text(35.8,2.55,"35 分钟原上限",color=grey,fontsize=9)
k.set(xlim=(0,94),ylim=(4.6,-.55),yticks=range(5),yticklabels=[x+" "+names[x] for x in "ABCDE"],xlabel="游戏分钟 · × 阵亡，空心圆为 90 分钟观测上限")
k.grid(axis="x",alpha=.18)
title(p,"无尽 60–75 分 · 合格敌群占取样的比例")
long=b[(b.group=="long")&(b.start==60)].sort_values("strategy")
p.barh(np.arange(4),long.snapshots,color="#e0e7e4",height=.55,label="全部取样")
p.barh(np.arange(4),long.eligible,color=teal,height=.55,label="至少 8 只")
for i,(_,v) in enumerate(long.iterrows()):
    val="无法估计" if pd.isna(v.t80) else f"T80 {v.t80:.2f} 秒"
    p.text(59,i,f"{v.eligible:.0f}/60 · {val}",ha="right",va="center",fontsize=10,color=ink)
p.set(yticks=range(4),yticklabels=[x+" "+names[x] for x in long.strategy],xlim=(0,64),xlabel="取样次数 · E 已在 45:45 阵亡")
p.invert_yaxis();p.grid(axis="x",alpha=.13)
fig.text(.066,.038,"左上短线表示各盘最小到最大值。缺点表示无人到达或没有足够样本；清群耗时与满血占比独立测量。",color=grey)
fig.savefig(D/"combat.png",dpi=145);plt.close(fig)
