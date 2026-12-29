"""Rebuilds src/standards.json from a copy of github.com/cdisc-org/cdisc-rules-engine.
Use: python3 tools/build_standards.py PATH_TO_THAT_REPO"""
import pickle,sys,json
from pathlib import Path
class Safe(pickle.Unpickler):
    def find_class(self,m,n): raise pickle.UnpicklingError(f"blocked {m}.{n}")
load=lambda p: Safe(open(p,"rb")).load()
C=sys.argv[1].rstrip("/")+"/resources/cache/"
d=load(C+'standards_details.pkl'); m=load(C+'standards_models.pkl')
CTV=['2023-12-15','2024-03-29','2024-09-27','2025-03-28','2025-09-26','2026-03-27','2026-09-25']
P=[{c['conceptId']:c for c in load(C+f'sdtmct-{v}.pkl')['codelists']} for v in CTV]
used=set(); ig={}
MODEL={'3-2':'1-4','3-3':'1-7','3-4':'2-0'}
core={'Req':'R','Exp':'E','Perm':'P'}
for ver in ['3-2','3-3','3-4']:
  s=d['standards/sdtmig/'+ver]; ds={}
  for c in s['classes']:
    for x in c.get('datasets',[]):
      vs=[]
      for v in sorted(x['datasetVariables'],key=lambda v:int(v['ordinal'])):
        cl=[l['href'].split('/')[-1] for l in v['_links'].get('codelist',[])]; used|=set(cl)
        row=[v['name'],v['label'],core.get(v.get('core'),'P'),'N' if v.get('simpleDatatype')=='Num' else 'C']
        if cl: row.append(cl)
        vs.append(row)
      ds[x['name']]=[x['label'],c['name'],vs]
  mv={}
  for c in m['models/sdtm/'+MODEL[ver]]['classes']: mv[c['name']]=[v['name'] for v in c.get('classVariables',[])]
  ig[ver.replace('-','.')]={'ds':ds,'model':{k:v for k,v in mv.items() if v and k in('General Observations','Interventions','Events','Findings','Findings About')}}
  print(ver,len(ds),list(mv))
ct={}; ALL=(1<<7)-1
for i in sorted(used):
  T={}; name=ext=None; mask=0
  for k in range(7):
    if i in P[k]:
      c=P[k][i]; mask|=1<<k; name=c['submissionValue']; ext=c['extensible']
      for t in c['terms']: T[t['submissionValue']]=T.get(t['submissionValue'],0)|1<<k
  if mask: ct[i]=[name,1 if ext else 0,mask,[t if b==mask else [t,b] for t,b in T.items()]]
  else: print('never',i)
out={'ig':ig,'ctv':CTV,'ct':ct}
p=str(Path(__file__).parents[1]/'src/standards.json'); json.dump(out,open(p,'w'),separators=(',',':'),ensure_ascii=False)
import os,gzip; print(os.path.getsize(p),len(gzip.compress(open(p,'rb').read())))
