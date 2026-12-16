"""Generates the 50-mission Career catalogue (real Indian Railways halts legs from data/india) as TypeScript.
Run: python3 data/train/india/build_career_catalog.py   -> writes admin/src/careerCatalog.ts and backend/src/career/careerCatalog.ts
"""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
T = json.load(open(f'{ROOT}/data/train/india/trains.json'))
S = json.load(open(f'{ROOT}/data/train/india/schedules.json'))
ST = {r[0]: r[1] for r in json.load(open(f'{ROOT}/data/train/india/stations.json'))}
TN = {r[0]: (r[1], r[2]) for r in T}

# (train, from, to) — existing missions 1-6 keep their ids/values; phase blocks of 10.
LEGS = [
 # Phase 1 - Basic Operations (Delhi -> Amritsar corridor)
 ('12497','NDLS','PNP'),('12497','PNP','KUN'),('12497','KUN','KKDE'),('12497','KKDE','UMB'),('12497','UMB','LDH'),('12029','LDH','ASR'),
 ('12011','UMB','CDG'),('12013','SIR','LDH'),('12029','JUC','BEAS'),('12031','BEAS','ASR'),
 # Phase 2 - Intermediate Driving (Mumbai-Gujarat & Delhi-Agra-Bhopal)
 ('12009','BCT','BVI'),('12009','BVI','VAPI'),('12009','VAPI','ST'),('12009','ST','BH'),('12009','BH','BRC'),
 ('12009','BRC','ANND'),('12002','NDLS','MTJ'),('12002','MTJ','AGC'),('12002','AGC','MRA'),('12002','MRA','GWL'),
 # Phase 3 - Signal & Junction
 ('12015','GGN','RE'),('12015','RE','AWR'),('12015','AWR','JP'),('12017','GZB','MTC'),('12017','MTC','MOZ'),
 ('12017','MOZ','SRE'),('12017','SRE','RK'),('12017','RK','HW'),('12017','HW','DDN'),('12621','JHS','GWL'),
 # Phase 4 - Advanced Challenges (Howrah-Odisha, Bengal)
 ('12839','HWH','KGP'),('12839','KGP','BLS'),('12839','BLS','BHC'),('12839','BHC','JJKR'),('12839','JJKR','CTC'),
 ('12841','BHC','CTC'),('12019','HWH','DGR'),('12019','MURI','RNC'),('12023','HWH','DGR'),('12801','BLS','KGP'),
 # Phase 5 - Grand Finale (South & long sectors)
 ('12627','YNK','HUP'),('12627','HUP','SSPN'),('12627','DMM','ATP'),('12627','ATP','GY'),('12615','MAS','GDR'),
 ('12615','NLR','OGL'),('12723','SC','KZJ'),('12723','KZJ','RDM'),('12423','SPGN','MEG'),('12951','ST','BRC'),
]
assert len(LEGS) == 50
PHASES = [
 (1,'Phase 1','Basic Operations'),(2,'Phase 2','Intermediate Driving'),(3,'Phase 3','Signal & Junction'),
 (4,'Phase 4','Advanced Challenges'),(5,'Phase 5','Grand Finale'),
]
LEGACY = {
 1:('MIS_01_NDLS_PNP','Delhi Corridor Express',100,80,'SCN_IN_CLEAR'),2:('MIS_02_PNP_KUN','Haryana Plains Sprinter',120,90,'SCN_IN_CLEAR'),
 3:('MIS_03_KUN_KKDE','Junction Approach Control',140,100,'SCN_IN_CLEAR'),4:('MIS_04_KKDE_UMB','Monsoon Amber Holds',160,100,'SCN_IN_RAIN'),
 5:('MIS_05_UMB_LDH','Punjab Industrial Rain Run',200,110,'SCN_IN_RAIN'),6:('MIS_06_LDH_ASR','Swarna Shatabdi Finale',250,120,'SCN_IN_CLEAR'),
}
NOUN = ['Gateway Run','Approach Control','Express Dash','Signal Drill','Junction Challenge','Night Mail Run','Punctuality Trial','Heavy Haul','Corridor Sprint','Grand Run']
def short(name): return name.title().replace('Jn','Jn').strip()
out=[]
for i,(tr,a,b) in enumerate(LEGS, start=1):
    rows = S[tr]
    ra = next(r for r in rows if r[0]==a); rb = next(r for r in rows if r[0]==b)
    assert rows.index(ra) < rows.index(rb), (tr,a,b)
    dist = round(rb[4]-ra[4],1)
    phase = (i-1)//10+1
    tname, ttype = TN[tr]
    fn, tn_ = short(ST.get(a,a)), short(ST.get(b,b))
    if i in LEGACY:
        mid, title, reward, minscore, scn = LEGACY[i]
    else:
        mid = f'MIS_{i:02d}_{a}_{b}'
        title = f'{tn_} {NOUN[i % len(NOUN)]}'
        reward = 120 + i*8 + (phase-1)*20
        minscore = min(140, 100 + (phase-1)*8 + (4 if dist>100 else 0))
        scn = 'SCN_IN_RAIN' if (i % 3 == 0 and phase >= 2) else 'SCN_IN_CLEAR'
    if phase == 1: diff = 'Easy' if i <= 4 else 'Medium' if i <= 8 else 'Easy'
    elif phase == 2: diff = 'Easy' if dist < 60 else 'Medium'
    elif phase == 3: diff = 'Medium'
    elif phase == 4: diff = 'Medium' if dist < 70 else 'Hard'
    else: diff = 'Hard' if dist < 100 else 'Expert'
    if i in (6,): diff='Medium'
    if i in (4,5): diff = 'Medium' if i==4 else 'Hard'
    if i in (1,2): diff='Easy'
    if i==3: diff='Medium'
    objectives = [f'Reach {tn_} on time', 'Follow all signals', 'Maintain speed limit']
    if phase >= 3: objectives.append('Stop correctly at the platform marker')
    if scn == 'SCN_IN_RAIN': objectives.append('Drive safely in monsoon rain')
    if phase >= 4: objectives.append(f'Score at least {minscore} points')
    kind = 'vande' if ttype in ('Shtb','JShtb','Raj','Drnt') else ('station' if i % 2 == 0 else 'loco')
    out.append(dict(missionId=mid, order=i, phase=phase, title=f'Mission {i} · {title}', subtitle=f'{fn} → {tn_}',
        trainNumber=tr, trainName=tname, fromCode=a, fromName=fn, toCode=b, toName=tn_, distanceKm=dist,
        scenarioId=scn, rewardPoints=reward, minScore=minscore, difficulty=diff,
        description=f'Operate the {tname} from {fn} to {tn_}. Maintain speed, follow signals and reach on time.',
        objectives=objectives, imageKey=kind))
body = '''// AUTO-GENERATED by data/train/india/build_career_catalog.py — real halt-to-halt legs from the IR timetable dataset.
export type MissionDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Expert';
export interface CareerMissionDef {
  missionId: string; order: number; phase: number; title: string; subtitle: string;
  trainNumber: string; trainName: string; fromCode: string; fromName: string; toCode: string; toName: string;
  distanceKm: number; scenarioId: 'SCN_IN_CLEAR' | 'SCN_IN_RAIN'; rewardPoints: number; minScore: number;
  difficulty: MissionDifficulty; description: string; objectives: string[]; imageKey: 'loco' | 'station' | 'vande';
}
export const CAREER_PHASES = %s;
export const CAREER_MISSION_CATALOG: CareerMissionDef[] = %s;
''' % (json.dumps([dict(phase=p,label=l,name=n,from_=(p-1)*10+1,to=p*10) for p,l,n in PHASES]).replace('from_','from'), json.dumps(out, indent=1, ensure_ascii=False))
for path in (f'{ROOT}/admin/src/games/train/careerCatalog.ts', f'{ROOT}/backend/src/games/train/career/careerCatalog.ts'):
    open(path,'w').write(body)
print('ok', len(out), [ (m['order'],m['distanceKm'],m['difficulty']) for m in out[:12]])
