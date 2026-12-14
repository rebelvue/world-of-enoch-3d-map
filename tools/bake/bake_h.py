import numpy as np, os, sys, time
from PIL import Image
from multiprocessing import Pool
from common import *
L=int(sys.argv[1]); T=256; P=60; H,W=180*P,360*P
OUT="repo/height"; G=None
def init():
    global G
    G=np.fromfile("hgrid60.int16",dtype=np.int16).reshape(H,W)
def enc(h):
    v=np.clip(np.round(h),-32768,32767)+32768.0
    v=np.round(v*256)/256
    R=np.floor(v/256); Gc=np.floor(v-R*256); B=np.round((v-np.floor(v))*256)
    return np.dstack([R,Gc,np.minimum(B,255)]).astype(np.uint8)
def tile(job):
    ty,tx=job
    p=f"{OUT}/{L}/{ty}/{tx}.png"
    if os.path.exists(p): return 0
    X,Y,S=tile_coords(L,ty,tx,T)
    r=np.hypot(X,Y); lat=90-180*np.minimum(r,1); lon=np.degrees(np.arctan2(X,Y))
    fy=np.clip((90-lat)*P-0.5,0,H-1.001); fx=(lon+180)*P-0.5
    y0=np.floor(fy).astype(np.int64); x0=np.floor(fx).astype(np.int64)
    wy=fy-y0; wx=fx-x0; y1=np.minimum(y0+1,H-1); x0m=x0%W; x1=(x0+1)%W
    a=G[y0,x0m].astype(np.float32); b=G[y0,x1]; c=G[y1,x0m]; d=G[y1,x1]
    h=(a+(b-a)*wx)+((c+(d-c)*wx)-(a+(b-a)*wx))*wy
    h=np.where(r>1+2/S,0,h)
    os.makedirs(f"{OUT}/{L}/{ty}",exist_ok=True)
    Image.fromarray(enc(h),"RGB").save(p+".tmp.png","PNG",compress_level=9); os.replace(p+".tmp.png",p)
    return 1
if __name__=="__main__":
    jobs=tiles_in_disc(L); print("tiles",len(jobs),flush=True); t=time.time()
    with Pool(2,initializer=init) as pool:
        for k,_ in enumerate(pool.imap_unordered(tile,jobs,chunksize=8)):
            if k%500==0: print(k,round(time.time()-t),flush=True)
    print("DONE",round(time.time()-t),flush=True)
