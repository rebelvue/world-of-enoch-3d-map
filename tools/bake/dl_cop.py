import os, numpy as np, time, concurrent.futures as cf
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",GDAL_HTTP_MAX_RETRY="5",GDAL_HTTP_RETRY_DELAY="2",VSI_CACHE="FALSE")
import rasterio
from rasterio.enums import Resampling
P=60
names=[l.strip() for l in open("tileList.txt") if l.strip()]
H,W=180*P,360*P
import glob
os.makedirs("src/cop/parts",exist_ok=True)
done=set()
for f in glob.glob("src/cop/parts/*.npz"):
    done|=set(np.load(f).files)
buf={}
todo=[n for n in names if n not in done]
print("todo",len(todo),flush=True)
def work(n):
    p=n.split("_"); la=p[3]; lo=p[5]
    lat=int(la[1:])*(1 if la[0]=="N" else -1); lon=int(lo[1:])*(1 if lo[0]=="E" else -1)
    u=f"/vsicurl/https://copernicus-dem-90m.s3.amazonaws.com/{n}/{n}.tif"
    for a in range(4):
        try:
            with rasterio.open(u,overview_level=1) as s:
                arr=s.read(1,out_shape=(P,P),resampling=Resampling.average)
            buf[n]=np.clip(np.round(arr),-32000,32000).astype(np.int16)
            return n
        except Exception as e:
            err=e; time.sleep(2*(a+1))
    print("FAIL",n,err,flush=True); return None
t=time.time(); k=0
def dump():
    global buf
    if buf:
        b=buf; buf={}
        np.savez(f"src/cop/parts/p{int(time.time()*1000)}.npz",**b)
with cf.ThreadPoolExecutor(16) as ex:
    for r in ex.map(work,todo):
        k+=1
        if k%1000==0: dump(); print(k,round(time.time()-t),flush=True)
dump(); print("DONE",k,round(time.time()-t),flush=True)
