"""Render the standalone dashboard and publication-size figures from the exported tables."""
from pathlib import Path
import json
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib.ticker import FuncFormatter,MaxNLocator
from matplotlib import font_manager
D=Path(__file__).resolve().parent
for font in [Path('C:/Windows/Fonts/msyh.ttc'),Path('C:/Windows/Fonts/simhei.ttf')]:
    if font.exists():
        font_manager.fontManager.addfont(str(font))
        plt.rcParams['font.family']=font_manager.FontProperties(fname=str(font)).get_name()
        break
plt.rcParams.update({'axes.unicode_minus':False,'font.size':10,'axes.edgecolor':'#c6cecc','text.color':'#203744','axes.labelcolor':'#38505b','xtick.color':'#48606b','ytick.color':'#48606b'})
COL={'old':'#275e92','trial':'#b96632','loop':'#08796c'}; LAB={'old':'原版','trial':'第一次试调','loop':'第二次试调'}
minutes=pd.read_csv(D/'data/minutes.csv');runs=pd.read_csv(D/'data/runs.csv');stages=pd.read_csv(D/'data/stages.csv')
def scope(df,mode='campaign',pilot='route'):
    return df[(df['mode']==mode)&(df.pilot==pilot)&(df.batch==240)&(~df.run.str.contains('seedcontrol'))].copy()
def style(ax,title,ylabel=''):
    ax.set_facecolor('#fff');ax.set_title(title,loc='left',weight='bold',fontsize=13,pad=9)
    ax.set_axisbelow(True)
    ax.set_ylabel(ylabel,fontsize=9);ax.grid(axis='y',color='#dce3e0',linewidth=.7);ax.spines[['top','right']].set_visible(False)
    ax.set_xlabel('游戏时间（分钟）',fontsize=9)
def figure(title,sub):
    fig,axes=plt.subplots(2,2,figsize=(13.5,8.2));fig.patch.set_facecolor('#f6f5f1')
    fig.subplots_adjust(top=.805,bottom=.135,left=.085,right=.97,hspace=.52,wspace=.23)
    fig.text(.064,.941,title,fontsize=24,weight='bold');fig.text(.065,.889,sub,fontsize=11,color='#4c636c')
    return fig,axes.flat
def series(ax,df,metric,profiles=('old','trial','loop'),horizon=None):
    for p in profiles:
        z=df[df['profile']==p].copy()
        if horizon:z=z[z.a<horizon*60]
        y=z.groupby('a')[metric].median().sort_index()
        ax.plot(y.index/60+1,y.values,color=COL[p],linewidth=2 if p!='trial' else 1.6,linestyle='--' if p=='trial' else '-',label=LAB[p],marker='.' if len(y)<17 or metric in ('shelfPrice','ratio','cohortT80','birthP80','entryP80','offFraction') else None,markersize=5)
def chapters(ax,points):
    for x in points:ax.axvline(x,color='#9eaead',ls=':',lw=.85,zorder=0)
def save(fig,name,note):
    fig.text(.066,.046,note,fontsize=9,color='#465e66')
    fig.savefig(D/name,dpi=146,facecolor=fig.get_facecolor());plt.close(fig)
camp=scope(minutes);end=scope(minutes,'endless')
timing=pd.read_csv(D/'data/timing-minutes.csv')
tc=timing[(timing['mode']=='campaign')&(timing.pilot=='route')].copy()
tc['a']*=60
fig,axs=figure('战役的压力峰出现在构筑成型之前','预判走位组，五种策略。曲线为仍有观测盘的分钟中位数，阵亡后停止计入。')
a,b,c,d=axs
style(a,'开局十五分钟的武器潜力','飞弹面板 DPS · 对数刻度');series(a,camp,'sheet',horizon=15);a.set_yscale('log');a.legend(frameon=False,fontsize=9);chapters(a,[4,5,10])
style(b,'屏内至少八只时，清掉八成需要多久','逐帧 T80（秒）');series(b,tc,'cohortT80',horizon=15);chapters(b,[4,5,10])
style(c,'实战扣血受到供怪速度限制','每秒生命值');y=camp[camp['profile']=='old'].groupby('a')[['dps','pressure']].median()
c.plot(y.index/60+1,y.dps,color=COL['old'],lw=2.3,label='真实扣血（含首领）');c.plot(y.index/60+1,y.pressure,color='#b15b33',ls='--',lw=1.5,label='新生非首领总血量');c.legend(frameon=False,fontsize=9);chapters(c,[15,30,42])
style(d,'同一计时，多少策略仍在战斗','盘数 / 5')
for p,pilot,ls in [('old','route','-'),('loop','route','--'),('old','circle',':'),('loop','circle','-.')]:
    rr=scope(runs,pilot=pilot);times=rr[rr['profile']==p].t.values/60
    x=np.unique(np.r_[0,times,54]);yy=[sum(times>=k-.0001) if k==54 else sum(times>k) for k in x]
    d.step(x,yy,where='post',color=COL[p],linestyle=ls,lw=2.0,label=LAB[p]+' · '+('预判' if pilot=='route' else '绕圈'))
d.legend(frameon=False,fontsize=8,ncols=2);d.set_ylim(-.2,5.4);d.set_xlim(0,54);d.yaxis.set_major_locator(MaxNLocator(integer=True))
save(fig,'combat.png','固定敌群逐帧计时，起点不足八只时留白。左下两条曲线的差额还包括首领、场上库存及治疗。')
fig,axs=figure('战役货架耗尽，无尽高层刻印另有价格墙','战役与无尽分别计算。报价缺失处留白；刻印选取本盘当前最高层的下一层价格。')
a,b,c,d=axs
style(a,'战役钱包余额','金币');series(a,camp,'coins');chapters(a,[15,30,42]);a.legend(frameon=False,fontsize=9)
style(b,'战役普通商品实际报价','金币');series(b,camp,'shelfPrice');chapters(b,[15,30,42])
style(c,'无尽刻印要赚多少分钟','报价 / 过去 60 秒金币收入 · 对数');series(c,end,'forgeRatio');c.set_yscale('log');chapters(c,[10,20,30])
style(d,'战役每分钟金币流入与流出','金币 / 分钟 · 对称对数')
for p in ['old','loop']:
    z=camp[camp['profile']==p].groupby('a')[['income','spend']].median()
    for fld,label,line in [('income','收入','-'),('spend','消耗','--')]:
        d.plot(z.index/60+1,z[fld],color=COL[p],ls=line,lw=1.7,label=LAB[p]+' '+label)
d.set_yscale('symlog',linthresh=25);d.legend(frameon=False,fontsize=8,ncols=2);chapters(d,[15,30,42])
save(fig,'economy.png','原版与第一版有四盘无尽进入第 30 分钟，第二版只有一盘。晚段跨版本视作幸存样本比较。')
fig,axs=figure('购买、委托和重复挑战发生在不同时间尺度','前两图显示预判走位战役。下排比较同一均衡采购策略的三个原版种子，以及两种模式的同种子终点。')
a,b,c,d=axs
style(a,'可做实质权衡的购物机会','进店有 ≥2 种有效选择的次数 / 分钟');series(a,camp,'multiPM');chapters(a,[15,30,42]);a.legend(frameon=False,fontsize=9)
style(b,'空货架占战斗时间','占比');series(b,camp,'poolEmpty');b.yaxis.set_major_formatter(FuncFormatter(lambda x,pos:f'{x:.0%}'));chapters(b,[15,30,42])
si=pd.read_csv(D/'data/similarity.csv');group=si[(si['profile']=='old')&(si['mode']=='campaign')&(si.pilot=='route')&(si.fixedStrategy)]
bands=['0-5','5-10','10-15','15-30','30-42','42-54'];jj=group.groupby('stageBand')[['enemyJ','weaponJ']].median().reindex(bands)
style(c,'敌人组合与武器组合的跨种子相似度','Jaccard 相似度');xx=np.arange(len(bands));c.bar(xx-.17,jj.enemyJ,.34,color=COL['old'],label='一分钟内出现的敌种');c.bar(xx+.17,jj.weaponJ,.34,color='#a27545',label='分钟末武器种类');c.set_xticks(xx,bands);c.set_xlabel('战役阶段（分钟）');c.set_ylim(0,1.16);c.legend(frameon=False,fontsize=8,ncols=2)
style(d,'达到战役终点 / 无尽观测上限','盘数 / 5');xx=np.arange(3);d.set_xticks(xx,['原版','第一次试调','第二次试调']);d.set_xlabel('预判走位 · 结果分母固定为五盘');d.set_ylim(0,5)
for offset,mode,label,color in [(-.17,'campaign','战役 54 分钟',COL['old']),(.17,'endless','无尽 35 分钟','#519784')]:
    z=scope(runs,mode);vals=[sum(z[z['profile']==p].reason.isin(['victory','cap'])) for p in ['old','trial','loop']]
    d.bar(xx+offset,vals,.34,color=color,label=label);d.bar_label(d.containers[-1],padding=2)
d.legend(frameon=False,fontsize=8,ncols=2)
save(fig,'decisions.png','相似度以共同存活的完整分钟计算，武器只比较种类。五盘终点计数描述这组策略与种子。')
fig,axs=figure('怪物多久死亡，取决于从哪里开始计时','同一批战役按 60 Hz 重放。按种子先算分位数，再在有观测的策略间取中位数；灰色虚线为换章时刻。')
a,b,c,d=axs
for ax,key,title,unit in [(a,'cohortT80','屏内固定敌群，清掉八成','秒，起点至少 8 只'),
    (b,'birthP80','所有自然及机制生成敌人，出生至死亡','非首领寿命 P80（秒）'),
    (c,'entryP80','曾经入屏的敌人，首次入屏至死亡','入屏后寿命 P80（秒）'),
    (d,'offFraction','死亡前从未进入屏幕的敌人','占已死亡非首领比例')]:
    style(ax,title,unit);series(ax,tc,key,('old','loop'));chapters(ax,[15,30,42])
    if key!='offFraction':
        ax.set_yscale('symlog',linthresh=1,linscale=.85)
        ax.set_ylim(bottom=0)
        ax.set_yticks([x for x in [0,.5,1,3,10,30,100,300] if x<=ax.get_ylim()[1]])
        ax.yaxis.set_major_formatter(FuncFormatter(lambda x,pos:f'{x:g}'))
    else:ax.yaxis.set_major_formatter(FuncFormatter(lambda x,pos:f'{x:.0%}'))
a.legend(frameon=False,fontsize=9)
save(fig,'clearance.png','前三图保留亚秒分辨率，使用对称对数秒轴。无合格样本或删失后无法估计分位数时断线，详细分母见交互图。')
pair_file=D/'data/aim-pairs.csv'
if pair_file.exists():
    pairs=pd.read_csv(pair_file)
    late=pairs[pairs.a==42]
    strategies=['A','B','C','D','E']
    x=np.arange(len(strategies))
    fig,axs=plt.subplots(1,2,figsize=(12.0,4.5))
    fig.patch.set_facecolor('#f6f5f1')
    fig.subplots_adjust(left=.08,right=.98,top=.73,bottom=.22,wspace=.27)
    fig.text(.06,.92,'首次锁敌须入屏，对不同构筑的影响',fontsize=19,weight='bold')
    fig.text(.061,.845,'第二版同种子配对 · 战役 42–54 分钟 · E 的两盘均在首章死亡',fontsize=10,color='#4c636c')
    for ax,key,title,unit in zip(axs,['offFraction','entryP80'],['首次入屏之前就已死亡','首次入屏后还能活多久'],['同期出生且已死亡的非首领占比','入屏后寿命 P80（秒）']):
        style(ax,title,unit)
        for off,aim,label,color in [(-.19,'world','按世界距离锁定','#285e91'),(.19,'visible','首次锁定须入屏','#078370')]:
            vals=late[late.aim==aim].set_index('strategy')[key].reindex(strategies)
            bars=ax.bar(x+off,vals,.36,color=color,label=label)
            tags=['' if not np.isfinite(n) else f'{n:.1%}' if key=='offFraction' else f'{n:.2f}' for n in vals]
            ax.bar_label(bars,labels=tags,fontsize=8,padding=2)
        ax.set_xticks(x,['A 主武器','B 经济','C 均衡','D 生存','E 缺测']);ax.set_xlabel('')
        ax.set_xlim(-.55,4.5);ax.set_ylim(0,.78 if key=='offFraction' else 1.55)
        if key=='offFraction':ax.yaxis.set_major_formatter(FuncFormatter(lambda v,pos:f'{v:.0%}'))
    axs[0].legend(frameon=False,fontsize=8,ncols=2,loc='upper center')
    fig.text(.063,.065,'首发锁定影响玩家和宠物的飞弹。已发弹道、穿透、弹射和其他武器照常结算。',fontsize=9,color='#465e66')
    fig.savefig(D/'aim.png',dpi=146,facecolor=fig.get_facecolor());plt.close(fig)
presets=D/'data/preset-outcomes.csv'
if presets.exists():
    pr=pd.read_csv(presets);fig,ax=plt.subplots(figsize=(10,4.1));fig.patch.set_facecolor('#f6f5f1');fig.subplots_adjust(left=.11,bottom=.19,top=.82,right=.96)
    ax.set_title('无尽敏感性试验 · 五个预判策略的实际终点',loc='left',fontsize=16,weight='bold')
    x=np.arange(5);base=scope(runs,'endless');base=base[base['profile']=='loop'].sort_values('strategy')
    for shift,labels,values,color in [(-.23,'第二版基准',base.t/60,COL['old']),(0,'宽松档',pr[pr.preset=='gentle'].sort_values('id').t/60,COL['loop']),(.23,'高压档',pr[pr.preset=='firm'].sort_values('id').t/60,COL['trial'])]:
        if len(values)==5:ax.bar(x+shift,values,.22,color=color,label=labels)
    ax.axhline(35,ls=':',lw=1,color='#617371');ax.set_xticks(x,['A 主武器','B 经济','C 均衡','D 生存','E 随机']);ax.set_ylabel('存活分钟（上限 35）');ax.set_ylim(0,38);ax.legend(frameon=False,ncols=3,loc='upper left');ax.spines[['top','right']].set_visible(False)
    fig.savefig(D/'presets.png',dpi=145,facecolor=fig.get_facecolor());plt.close(fig)
source=(D/'dashboard.template.html').read_text(encoding='utf8')
payload=(D/'data/dashboard.json').read_text(encoding='utf8')
(D/'dashboard.html').write_text(source.replace('__DASH_DATA__',payload.replace('</','<\\/')),encoding='utf8')
print('dashboard.html and available combat, economy, decisions, clearance, aim and preset figures')

