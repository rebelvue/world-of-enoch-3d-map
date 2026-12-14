import numpy as np
def hash2(ix,iy,seed):
    h=(ix.astype(np.int64)*374761393 + iy.astype(np.int64)*668265263 + seed*2147483647) & 0xFFFFFFFF
    h=((h ^ (h>>13))*1274126177) & 0xFFFFFFFF
    h=h ^ (h>>16)
    return (h & 0xFFFF).astype(np.float32)/65535.0
def vnoise(x,y,seed):
    ix=np.floor(x); iy=np.floor(y); fx=x-ix; fy=y-iy
    ix=ix.astype(np.int64); iy=iy.astype(np.int64)
    fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy)
    a=hash2(ix,iy,seed); b=hash2(ix+1,iy,seed); c=hash2(ix,iy+1,seed); d=hash2(ix+1,iy+1,seed)
    return (a+(b-a)*fx)+((c+(d-c)*fx)-(a+(b-a)*fx))*fy
def fbm(x,y,seed,oct=5):
    s=0; amp=0.5; tot=0
    for o in range(oct):
        s=s+amp*vnoise(x,y,seed+o*17); tot+=amp; x=x*2.03+11.3; y=y*2.03+7.7; amp*=0.5
    return s/tot
def smooth(t):
    t=np.clip(t,0,1); return t*t*(3-2*t)
def tile_coords(L,ty,tx,T):
    S=T*2**L
    px=tx*T+np.arange(T)+0.5; py=ty*T+np.arange(T)+0.5
    X,Y=np.meshgrid(px/S*2-1, py/S*2-1)
    return X.astype(np.float64),Y.astype(np.float64),S
def tiles_in_disc(L):
    n=2**L; out=[]
    for ty in range(n):
        for tx in range(n):
            x0=tx/n*2-1; x1=(tx+1)/n*2-1; y0=ty/n*2-1; y1=(ty+1)/n*2-1
            cx=min(max(0,x0),x1); cy=min(max(0,y0),y1)
            if cx*cx+cy*cy<1: out.append((ty,tx))
    return out
