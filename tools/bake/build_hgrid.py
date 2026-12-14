import numpy as np, rasterio, glob
P=60; H,W=180*P,360*P
cop=np.fromfile("src/cop/cop60.int16",dtype=np.int16).reshape(H,W)
import os,sys
gp="src/gebco/gebco60.int16"
if not os.path.exists(gp+".ok"):
  geb=np.memmap(gp,dtype=np.int16,mode="w+",shape=(H,W))
  for f in sorted(glob.glob("src/gebco/*.tif")):
    with rasterio.open(f) as s:
        b=s.bounds; r0=int(round((90-b.top)*P)); c0=int(round((b.left+180)*P))
        for rr in range(0,s.height,2400):
            a=s.read(1,window=((rr,rr+2400),(0,s.width))).astype(np.float32)
            a=a.reshape(600,4,s.width//4,4).mean((1,3))
            geb[r0+rr//4:r0+rr//4+600,c0:c0+s.width//4]=np.round(a).astype(np.int16)
    print(f,flush=True)
  geb.flush(); open(gp+".ok","w").close()
if len(sys.argv)>1 and sys.argv[1]=="gebonly": sys.exit()
geb=np.fromfile(gp,dtype=np.int16).reshape(H,W)
out=np.zeros((H,W),np.int16)
st={"cop":0,"gebsea":0,"landgap":0}
for r in range(0,H,1080):
    c=cop[r:r+1080].astype(np.int32); g=geb[r:r+1080].astype(np.int32)
    valid=c!=-32768
    use_g=(~valid)|((np.abs(c)<1)&(g<0))
    h=np.where(use_g,np.minimum(g,0),c)
    st["cop"]+=int((~use_g).sum()); st["gebsea"]+=int((use_g&(g<0)).sum()); st["landgap"]+=int(((~valid)&(g>0)).sum())
    out[r:r+1080]=h.astype(np.int16)
out.tofile("/tmp/enoch/hgrid60.int16"); print(st)
