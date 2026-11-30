import math, json
C=[(393.5,320),(393.5,174.8),(265,102.5),(106.5,191.7),(106.5,310.9),(410.5,482),(410.5,629),(265,711),(107.5,622.3),(107.5,492)]
SP=29.0
def offset(pts,d):
    out=[]; n=len(pts)
    def nrm(a,b):
        dx,dy=b[0]-a[0],b[1]-a[1]; L=math.hypot(dx,dy); return (-dy/L,dx/L)
    for i in range(n):
        if i==0: nx,ny=nrm(pts[0],pts[1]); out.append((pts[0][0]+nx*d,pts[0][1]+ny*d)); continue
        if i==n-1: nx,ny=nrm(pts[-2],pts[-1]); out.append((pts[-1][0]+nx*d,pts[-1][1]+ny*d)); continue
        n1=nrm(pts[i-1],pts[i]); n2=nrm(pts[i],pts[i+1]); mx,my=n1[0]+n2[0],n1[1]+n2[1]; L=math.hypot(mx,my); mx,my=mx/L,my/L
        k=d/(mx*n1[0]+my*n1[1]); out.append((pts[i][0]+mx*k,pts[i][1]+my*k))
    return out
offs=[-2.5,-1.5,-.5,.5,1.5,2.5]
raw=[offset(C,o*SP) for o in offs]
# Arm ends are cut by a diagonal (like the reference): top arm through (470,345), bottom arm through (35,458), slope 0.6.
def top_cut(x): return 345-0.6*(470-x)
def bot_cut(x): return 458+0.6*(x-35)
tracks=[]; nodes=[]
for i,t in enumerate(raw):
    t=list(t)
    xs=t[0][0]; ye=top_cut(xs); xb=t[-1][0]; yb=bot_cut(xb)
    inner=0<i<5
    sh=14 if inner else 0   # inner tracks stop short of the cut with a node
    t[0]=(xs, ye - (sh if inner else 0)); t[-1]=(xb, yb + (sh if inner else 0))
    tracks.append(t)
    if inner: nodes += [t[0], t[-1]]
cuts=[(tracks[0][0],tracks[5][0]),(tracks[0][-1],tracks[5][-1])]
VIAS=[(130,100),(305,120),(202,162),(97,245),(148,270),(193,397),(345,430),(398,555),(425,582),(300,678),(192,685),(410,695)]
FLARES=[(465,150,1.0),(25,655,0.85)]
json.dump({"tracks":tracks,"cuts":cuts,"nodes":nodes,"vias":VIAS,"flares":FLARES},open('/tmp/s5/trace.json','w'))
