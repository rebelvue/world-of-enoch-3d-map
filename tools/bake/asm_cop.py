import numpy as np,glob
P=60;H,W=180*P,360*P
g=np.memmap("src/cop/cop60.int16",dtype=np.int16,mode="w+",shape=(H,W)); g[:]=-32768
n=0
for f in sorted(glob.glob("src/cop/parts/*.npz")):
    z=np.load(f)
    for k in z.files:
        p=k.split("_"); la=p[4]; lo=p[6]
        lat=int(la[1:])*(1 if la[0]=="N" else -1); lon=int(lo[1:])*(1 if lo[0]=="E" else -1)
        r0=(90-(lat+1))*P; c0=(lon+180)*P
        g[r0:r0+P,c0:c0+P]=z[k]; n+=1
g.flush(); print("placed",n)
