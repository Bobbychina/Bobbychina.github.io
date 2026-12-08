"""Retrospective design gates. Run after analyze.py and clearance.py."""
from pathlib import Path
import json,sys,os
import pandas as pd
import numpy as np
D=Path(__file__).resolve().parent/'data'
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(os.environ['USERPROFILE'])/'.codex/task-artifacts/vs-balance-20261206'
runs=pd.read_csv(D/'runs.csv');stages=pd.read_csv(D/'stages.csv')
timing_minutes=pd.read_csv(D/'timing-minutes.csv')
timing_stages=pd.read_csv(D/'timing-stages.csv')
out=[]
def gate(profile,key,value,low,high,n,unit):
    grade='未获取' if not np.isfinite(value) else '通过' if low<=value<=high else '未达'
    out.append([profile,key,unit,n,low,high,value,grade])
def filt(df,profile,mode='campaign',pilot='route'):
    return df[(df['profile']==profile)&(df['mode']==mode)&(df.pilot==pilot)&(df.batch==240)&(~df.run.str.contains('seedcontrol'))]
for p in ['old','trial','loop']:
    a=filt(stages,p);r=filt(runs,p)
    for band,field,label,lo,hi,unit in [
        ('0-5','ratio','前期普通标价的收入分钟数',.15,.55,'分钟'),('5-10','ratio','中期普通标价的收入分钟数',.20,.75,'分钟'),
        ('15-30','ratio','后期普通标价的收入分钟数',.20,.90,'分钟'),('15-30','actualToHP','后期实战DPS/在场普通均血',3,10,'标准敌生命/秒'),
        ('42-54','multiPM','末章至少两项有效的进店机会',.8,2.5,'次/分'),
        ('42-54','poolEmpty','末章空货架的战斗时间比例',0,.55,'比例'),('42-54','maxNewGap','末章首次内容最长空白',0,180,'秒'),
        ('15-30','spendIncome','中后期消耗/产出',.65,1.05,'比例')]:
        y=a[a.stageBand==band][field].dropna()
        gate(p,label,y.median(),lo,hi,len(y),unit)
    late=timing_stages.query("profile == @p and mode == 'campaign' and pilot == 'route' and a == 42")
    early=timing_minutes.query("profile == @p and mode == 'campaign' and pilot == 'route' and a == 2")
    for frame,field,label,lo,hi in [
        (early,'cohortT80','2–3分首轮尸潮T80（起点≥8只）',12,45),
        (late,'cohortT80','末章固定敌群T80（起点≥8只）',3,12),
        (late,'birthP80','末章非首领从出生起的寿命P80',4,14),
        (late,'entryP80','末章非首领从首次入屏起的寿命P80',2,8)]:
        y=frame[field].dropna()
        gate(p,label,y.median(),lo,hi,len(y),'秒')
    gate(p,'末章首次入屏前死亡占比（合并死亡数）',late.beforeEntry.sum()/late.dead.sum(),0,.30,len(late),'比例')
    gate(p,'末章合格屏内批覆盖率（合并采样数）',late.eligible.sum()/late.opportunities.sum(),.40,1,len(late),'比例')
    zz=filt(runs,p,pilot='circle')
    gate(p,'绕圈组五分钟存活盘数',sum(zz.t>=300),2,5,len(zz),'盘')
    zz=filt(runs,p,'endless');gate(p,'预判组35分钟无尽存活盘数',sum(zz.reason=='cap'),2,4,len(zz),'盘')
    gate(p,'战役通关盘数',sum(r.reason=='victory'),2,4,len(r),'盘')
    y=filt(stages,p,'endless');y=y[y.stageBand=='15-30'].forgeRatio.dropna()
    gate(p,'15–30分无尽最深刻印的收入分钟数',y.median(),.6,2.4,len(y),'分钟')
    victory=r[r.reason=='victory'];gate(p,'通关盘全局消耗/产出',(victory.spent/victory.earned).median(),.65,.95,len(victory),'比例')
    values=[];causes=[];risk=[]
    for run in r.run:
        ev=[json.loads(l) for l in (root/run/'events.jsonl').read_text(encoding='utf8').splitlines()]
        b=next((e for e in ev if e['type']=='boss_spawn'),None)
        k=next((e for e in ev if e['type']=='boss_kill'),None)
        if b and k:values.append(k['t']-b['t'])
        risk+= [int(e['win']) for e in ev if e['type']=='contract_end']
    gate(p,'首位战役首领实际击杀时间',np.median(values) if values else np.nan,25,85,len(values),'秒')
    gate(p,'已结算自选委托成功比例',np.mean(risk) if risk else np.nan,.55,.85,len(risk),'比例')
    deaths=runs[(runs['profile']==p)&(runs.main_matrix==1)&(runs.reason=='death')].cause.dropna()
    out.append([p,'失败来源分布（至少30个失败）','接触占比',len(deaths),0,.75,sum(k.startswith('contact/') for k in deaths)/max(1,len(deaths)),'样本不足' if len(deaths)<30 else '待复核'])
pd.DataFrame(out,columns=['profile','gate','unit','n','lo','hi','observed','result']).to_csv(D/'acceptance.csv',index=False,encoding='utf-8-sig')

