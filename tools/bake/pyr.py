import numpy as np, os, sys, time
from PIL import Image
from common import *
kind=sys.argv[1]; top=int(sys.argv[2])
def dec(p):
    a=np.asarray(Image.open(p).convert("RGB"),np.float64)
    return a[...,0]*256+a[...,1]+a[...,2]/256-32768
def enc(h):
    v=np.clip(np.round(h),-32768,32767)+32768.0
    R=np.floor(v/256); G=np.floor(v-R*256); B=np.minimum(np.round((v-np.floor(v))*256),255)
    return np.dstack([R,G,B]).astype(np.uint8)
for L in range(top-1,-1,-1):
    t=time.time(); n=0
    for ty,tx in tiles_in_disc(L):
        if kind=="img":
            T=512; acc=np.zeros((1024,1024,4),np.float32)
            for dy in (0,1):
                for dx in (0,1):
                    p=f"repo/imagery/{L+1}/{2*ty+dy}/{2*tx+dx}.webp"
                    if os.path.exists(p):
                        a=np.asarray(Image.open(p).convert("RGBA"),np.float32)
                        a[...,:3]*=a[...,3:]/255
                        acc[dy*512:dy*512+512,dx*512:dx*512+512]=a
            s=acc.reshape(512,2,512,2,4).mean((1,3))
            al=s[...,3:]; rgb=np.where(al>0,s[...,:3]*255/np.maximum(al,1e-3),0)
            out=f"repo/imagery/{L}/{ty}/{tx}.webp"; os.makedirs(os.path.dirname(out),exist_ok=True)
            if al.min()>=254.5: img=Image.fromarray(np.clip(rgb+0.5,0,255).astype(np.uint8),"RGB")
            else: img=Image.fromarray(np.dstack([np.clip(rgb+0.5,0,255),np.clip(al+0.5,0,255)]).astype(np.uint8),"RGBA")
            img.save(out,"WEBP",quality=80,method=4)
        else:
            acc=np.zeros((512,512))
            for dy in (0,1):
                for dx in (0,1):
                    p=f"repo/height/{L+1}/{2*ty+dy}/{2*tx+dx}.png"
                    if os.path.exists(p): acc[dy*256:dy*256+256,dx*256:dx*256+256]=dec(p)
            h=acc.reshape(256,2,256,2).mean((1,3))
            out=f"repo/height/{L}/{ty}/{tx}.png"; os.makedirs(os.path.dirname(out),exist_ok=True)
            Image.fromarray(enc(h),"RGB").save(out,"PNG",compress_level=9)
        n+=1
    print(kind,"L",L,n,round(time.time()-t),flush=True)
