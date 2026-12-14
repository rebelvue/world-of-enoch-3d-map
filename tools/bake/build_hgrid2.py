import numpy as np
P=60; H,W=180*P,360*P; CH=540
st={"cop":0,"gebsea":0,"landgap":0}
with open("hgrid60.int16","wb") as fo:
    for r in range(0,H,CH):
        c=np.fromfile("src/cop/cop60.int16",dtype=np.int16,count=CH*W,offset=r*W*2).reshape(CH,W).astype(np.int32)
        g=np.fromfile("src/gebco/gebco60.int16",dtype=np.int16,count=CH*W,offset=r*W*2).reshape(CH,W).astype(np.int32)
        valid=c!=-32768
        use_g=(~valid)|((np.abs(c)<1)&(g<0))
        h=np.where(~valid,g,np.where(use_g,np.minimum(g,0),c))
        st["cop"]+=int((~use_g).sum()); st["gebsea"]+=int((use_g&(g<0)).sum()); st["landgap"]+=int(((~valid)&(g>0)).sum())
        fo.write(h.astype(np.int16).tobytes())
print(st)
