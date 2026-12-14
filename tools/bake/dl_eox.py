import os, sys, time, threading, requests, concurrent.futures as cf
tl=threading.local()
Z=int(sys.argv[1]) if len(sys.argv)>1 else 7
N=2**Z
base="https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg"
root=f"src/eox/{Z}"
def get(yx):
    y,x=yx
    p=f"{root}/{y}/{x}.jpg"
    if os.path.exists(p) and os.path.getsize(p)>0: return 0
    os.makedirs(f"{root}/{y}",exist_ok=True)
    for a in range(6):
        try:
            if not hasattr(tl,"s"):
                tl.s=requests.Session(); tl.s.headers["User-Agent"]="enoch-tiles-bake/1.0 (one-time bake, contact hello@levidaragiu.art)"
            rr=tl.s.get(base.format(z=Z,y=y,x=x),timeout=60); rr.raise_for_status(); d=rr.content
            with open(p+".tmp","wb") as f: f.write(d)
            os.replace(p+".tmp",p); return len(d)
        except Exception as e:
            err=e; time.sleep(2**a)
    print("FAIL",y,x,err,flush=True); return -1
jobs=[(y,x) for y in range(N) for x in range(N)]
t=time.time(); tot=0; n=0
with cf.ThreadPoolExecutor(4) as ex:
    for r in ex.map(get,jobs):
        n+=1; tot+=max(r,0)
        if n%500==0: print(n,round(tot/1e6,1),"MB",round(time.time()-t),"s",flush=True)
print("DONE",n,round(time.time()-t),flush=True)
