import numpy as np, math
W=32768; D="/tmp/enoch"
m3=np.memmap(f"{D}/m3.u8",dtype=np.uint8,mode="r",shape=(4096,4096,3))
def my(lat): return (1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*4096
out=np.zeros((2,4096,3),np.float32)
for i,(a,b) in enumerate([(84.3,85.05),(-85.05,-84.3)]):
    y0=int(my(b)) if i==0 else int(my(a)); y1=int(math.ceil(my(a))) if i==0 else int(math.ceil(my(b)))
    y0=max(0,min(y0,y1-1)); y1=max(y1,y0+1)
    if i==0: rows=np.asarray(m3[0:max(2,int(my(84.3)))],np.float32)
    else: rows=np.asarray(m3[min(4094,int(my(-84.3))):4096],np.float32)
    c=rows.mean(0)
    k=33; pad=np.concatenate([c[-k:],c,c[:k]]); cs=np.cumsum(np.vstack([np.zeros((1,3)),pad]),0)
    sm=(cs[2*k+1:]-cs[:-2*k-1])/(2*k+1)
    out[i]=sm[:4096]
    print(i,rows.shape,out[i].mean(0),out[i].min(0),out[i].max(0))
np.save("edge_colors.npy",out)
