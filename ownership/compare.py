# Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved.
"""Read only: what the mega pack holds that the two packs it replaced and our other mods don't."""
import json,os,re,subprocess,urllib.request,zipfile,collections,hashlib
B=os.environ['MODIO_API_BASE'];H={'Accept':'application/json','Authorization':'Bearer '+os.environ['MODIO_WRITE_TOKEN'],'User-Agent':'gw-tools'}
get=lambda p:json.load(urllib.request.urlopen(urllib.request.Request(B+p,headers=H)))
mods={m['id']:m for m in get('/me/mods?game_id=264&_limit=100')['data']}
def load(i):
    f=f'/tmp/{i}.zip'; subprocess.run(['curl','-sSfL','-A','gw-tools','-H','Authorization: '+H['Authorization'],'-o',f,mods[i]['modfile']['download']['binary_url']],check=True); z=zipfile.ZipFile(f)
    names={};ids=set();txt={}
    for n in z.infolist():
        if n.is_dir(): continue
        names[n.filename.replace('\\','/')]=n.CRC
        l=n.filename.lower()
        if l.endswith('.sbc'): ids|=set(re.findall(r'<SubtypeId>\s*([^<]+?)\s*</SubtypeId>',z.read(n).decode('utf8','replace')))
        elif l.endswith(('.txt','.md','.sbmi','.cs')) : txt[n.filename]=z.read(n).decode('utf8','replace')[:600]
    return names,ids,txt
from concurrent.futures import ThreadPoolExecutor
P,*O=ThreadPoolExecutor(4).map(load,(6633491,6582801,6582790,6572679,6610193,6582918,6609814,6598191,6574187))
crc=set().union(*[set(o[0].values()) for o in O]); base=set().union(*[{n.split('/')[-1].lower() for n in o[0]} for o in O]); ids=set().union(*[o[1] for o in O])
new=[n for n,c in P[0].items() if c not in crc and n.split('/')[-1].lower() not in base]
d=collections.Counter('/'.join(n.split('/')[:-1]) for n in new)
json.dump({'files':len(P[0]),'same_content':sum(c in crc for c in P[0].values()),'new_files':len(new),'new_dirs':d.most_common(70),'new_sample':new[::max(1,len(new)//120)],'ids':len(P[1]),'new_ids':len(P[1]-ids),'new_id_sample':sorted(P[1]-ids)[:260],'texts':P[2],'credit_hits':sorted({n for n in P[0] if re.search('credit|licen|readme|author',n,re.I)})},open('ownership/compare.json','w'),indent=1)
