import numpy as np, os, sys, math, time
from PIL import Image
from multiprocessing import Pool
from common import *
L=int(sys.argv[1]); T=512
Z=7; W=2**Z*256; D="/tmp/enoch"; NM=6
OUT="repo/imagery"
PHI=math.degrees(math.atan(math.sinh(math.pi)))  # 85.0511
mips=None; bnd=None
def init():
    global mips,bnd
    mips=[np.memmap(f"{D}/m{l}.u8",dtype=np.uint8,mode="r",shape=(W>>l,W>>l,3)) for l in range(NM)]
    bnd=np.load("edge_colors.npy")  # (2,4096,3) north,south
def merc_y(lat):
    lat=np.clip(lat,-PHI,PHI)
    return (1-np.arcsinh(np.tan(np.radians(lat)))/math.pi)/2*W
def bil(m,X,Y):
    w=m.shape[1]; h=m.shape[0]
    X=X-0.5; Y=np.clip(Y-0.5,0,h-1.001)
    x0=np.floor(X); y0=np.floor(Y); fx=(X-x0)[...,None]; fy=(Y-y0)[...,None]
    x0=x0.astype(np.int64)%w; x1=(x0+1)%w; y0=y0.astype(np.int64); y1=np.minimum(y0+1,h-1)
    a=m[y0,x0].astype(np.float32); b=m[y0,x1].astype(np.float32); c=m[y1,x0].astype(np.float32); d=m[y1,x1].astype(np.float32)
    top=a+(b-a)*fx; bot=c+(d-c)*fx
    return top+(bot-top)*fy
def sample(X,Y,lod,taps,radial):
    # lod continuous; taps along Y spanning radial footprint (z7 px)
    lod=np.clip(lod,0,NM-1.001); l0=np.floor(lod).astype(int); fr=(lod-l0)[...,None]
    out=np.zeros(X.shape+(3,),np.float32)
    for l in np.unique(l0):
        msk=l0==l
        xs=X[msk]; ys=Y[msk]; rd=radial[msk]; f=fr[msk]
        acc=0
        for k in range(taps):
            oy=((k+0.5)/taps-0.5)*rd
            s0=bil(mips[l],xs/2**l,(ys+oy)/2**l)
            s1=bil(mips[l+1],xs/2**(l+1),(ys+oy)/2**(l+1)) if l+1<NM else s0
            acc=acc+s0+(s1-s0)*f
        out[msk]=acc/taps
    return out
def ice(X,Y,S,south):
    k=S/2  # normalized -> L-pixels scale; noise defined in L6-pixel units for consistency
    u=X*16384; v=Y*16384
    base=fbm(u/180,v/180,3 if south else 1,5)
    det=fbm(u/23,v/23,5 if south else 9,3)
    if not south:
        c=np.array([214,224,234],np.float32)
        floe=0.80+0.22*base[...,None]+0.08*det[...,None]
        lead=np.abs(fbm(u/70,v/70,21,5)-0.5)
        dark=smooth((0.012-lead)/0.012)[...,None]
        lead2=np.abs(fbm(u/25,v/25,41,3)-0.5)
        dark2=smooth((0.01-lead2)/0.01)[...,None]
        col=c*floe; col=col*(1-0.35*dark)+np.array([60,80,105],np.float32)*0.35*dark
        col=col*(1-0.15*dark2)+np.array([90,110,135],np.float32)*0.15*dark2
    else:
        c=np.array([250,251,253],np.float32)
        col=c*(0.955+0.035*base[...,None]+0.015*det[...,None])
    return col
def fill(col,lat,lon,X,Y,S):
    bi=((lon%360)/360*4096).astype(int)%4096
    for south in (0,1):
        lt=-lat if south else lat
        reg=lt>PHI-0.45
        if not reg.any(): continue
        b=bnd[south][bi[reg]]
        tex=ice(X[reg],Y[reg],S,south)
        nz=fbm(X[reg]*16384/60,Y[reg]*16384/60,31+south,3)[...,None]
        bcol=b*(0.95+0.1*nz)
        t=smooth((lt[reg]-PHI)/2.4)[...,None]
        fillc=bcol+(tex-bcol)*t
        inside=(lt[reg]<=PHI)[...,None]
        w=np.where(inside,smooth((lt[reg]-(PHI-0.45))/0.45)[...,None],1.0)
        col[reg]=col[reg]*(1-w)+fillc*w
    return col
def tile(job):
    ty,tx=job
    p=f"{OUT}/{L}/{ty}/{tx}.webp"
    if os.path.exists(p): return 0
    X,Y,S=tile_coords(L,ty,tx,T)
    r=np.hypot(X,Y); lat=90-180*r; lon=np.degrees(np.arctan2(X,Y))
    MX=(lon+180)/360*W; MY=merc_y(lat)
    clat=np.cos(np.radians(np.clip(lat,-PHI,PHI)))
    radial=(W/S)/clat; tang=W/(math.pi*S*np.maximum(r,1e-6))
    minor=np.minimum(radial,tang)
    lod=np.log2(np.maximum(minor,1.0))
    ratio=radial/np.maximum(minor,1.0)
    taps=int(min(6,max(1,math.ceil(float(ratio[r<1].max()) if (r<1).any() else 1))))
    radial_eff=np.where(ratio>1,radial,0.0)
    col=sample(MX,MY,lod,taps,radial_eff)
    col=fill(col,lat,lon,X,Y,S)
    a=np.clip((1-r)*S/2+0.5,0,1)
    rgb=np.clip(col+0.5,0,255).astype(np.uint8)
    os.makedirs(f"{OUT}/{L}/{ty}",exist_ok=True)
    if a.min()<1:
        img=Image.fromarray(np.dstack([rgb,(a*255+0.5).astype(np.uint8)]),"RGBA")
    else: img=Image.fromarray(rgb,"RGB")
    img.save(p+".tmp.webp","WEBP",quality=80,method=4); os.replace(p+".tmp.webp",p)
    return 1
if __name__=="__main__":
    jobs=tiles_in_disc(L)
    if len(sys.argv)>2: jobs=[j for j in jobs if f"{j[0]},{j[1]}" in sys.argv[2:]]
    print("tiles",len(jobs),flush=True); t=time.time(); n=0
    with Pool(2,initializer=init) as pool:
        for k,_ in enumerate(pool.imap_unordered(tile,jobs,chunksize=4)):
            if k%200==0: print(k,round(time.time()-t),flush=True)
    print("DONE",round(time.time()-t),flush=True)
