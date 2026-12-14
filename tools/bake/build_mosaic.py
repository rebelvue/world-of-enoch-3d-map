import numpy as np, os, sys
from PIL import Image
Z=7; N=2**Z; T=256; W=N*T
D="/tmp/enoch"
m0=np.memmap(f"{D}/m0.u8",dtype=np.uint8,mode="w+",shape=(W,W,3))
miss=0
for y in range(N):
    row=np.zeros((T,W,3),np.uint8)
    for x in range(N):
        p=f"/tmp/enoch/eox/{y}/{x}.jpg"
        try: row[:,x*T:(x+1)*T]=np.asarray(Image.open(p).convert("RGB"))
        except Exception as e: miss+=1; print("missing",p,e,flush=True)
    m0[y*T:(y+1)*T]=row
    if y%16==0: print("row",y,flush=True)
m0.flush()
prev=m0; w=W
for l in range(1,6):
    w2=w//2
    ml=np.memmap(f"{D}/m{l}.u8",dtype=np.uint8,mode="w+",shape=(w2,w2,3))
    S=2048
    for r in range(0,w,S):
        a=np.asarray(prev[r:r+S],dtype=np.uint16)
        b=(a[0::2,0::2]+a[1::2,0::2]+a[0::2,1::2]+a[1::2,1::2]+2)//4
        ml[r//2:(r+S)//2]=b.astype(np.uint8)
    ml.flush(); prev=ml; w=w2; print("mip",l,w2,flush=True)
print("DONE missing",miss)
