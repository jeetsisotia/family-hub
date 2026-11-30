import math, json
# Centre line of the circuit "S" in a 108 x 108 icon (safe zone 18..90). Orthogonal runs with 45-degree chamfers.
C=[(72,28),(46,28),(36,38),(36,44),(46,54),(62,54),(72,64),(72,70),(62,80),(34,80)]
def offset(pts,d):
    # miter offset of a polyline; normal = left of direction
    out=[]
    n=len(pts)
    def nrm(a,b):
        dx,dy=b[0]-a[0],b[1]-a[1]; L=math.hypot(dx,dy); return (-dy/L,dx/L)
    for i in range(n):
        if i==0: nx,ny=nrm(pts[0],pts[1]); out.append((pts[0][0]+nx*d,pts[0][1]+ny*d)); continue
        if i==n-1: nx,ny=nrm(pts[-2],pts[-1]); out.append((pts[-1][0]+nx*d,pts[-1][1]+ny*d)); continue
        n1=nrm(pts[i-1],pts[i]); n2=nrm(pts[i],pts[i+1]); mx,my=n1[0]+n2[0],n1[1]+n2[1]; L=math.hypot(mx,my); mx,my=mx/L,my/L
        cos=mx*n1[0]+my*n1[1]; k=d/cos
        out.append((pts[i][0]+mx*k,pts[i][1]+my*k))
    return out
G=4.6  # track spacing
tracks=[offset(C,-G),offset(C,0),offset(C,G)]
# shorten outer tracks a little at the ends so ends are staggered like a real board
def trim(p,a,b):
    p=list(p)
    def mv(P,Q,t): return (P[0]+(Q[0]-P[0])*t, P[1]+(Q[1]-P[1])*t)
    L0=math.dist(p[0],p[1]); p[0]=mv(p[0],p[1],a/L0)
    L1=math.dist(p[-1],p[-2]); p[-1]=mv(p[-1],p[-2],b/L1)
    return p
tracks=[trim(tracks[0],4,0),trim(tracks[1],0,4),trim(tracks[2],8,8)]
def d(p): return "M"+" L".join(f"{x:.2f},{y:.2f}" for x,y in p)
paths=[d(t) for t in tracks]
nodes=[]
for t in tracks: nodes += [t[0], t[-1]]
# two mid-board vias on the middle track (on the diagonal crossing)
m=tracks[1]; nodes.append(((m[3][0]+m[4][0])/2,(m[3][1]+m[4][1])/2)); nodes.append(((m[5][0]+m[6][0])/2,(m[5][1]+m[6][1])/2))
json.dump({"paths":paths,"nodes":[[round(x,2),round(y,2)] for x,y in nodes]},open('s.json','w'))
grad='''<linearGradient id="g" x1="78" y1="30" x2="30" y2="82" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#22D3EE"/><stop offset=".45" stop-color="#3B82F6"/><stop offset="1" stop-color="#A855F7"/></linearGradient>'''
svg=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="432" height="432"><defs>{grad}
<radialGradient id="glow" cx="54" cy="56" r="40" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3B82F6" stop-opacity=".28"/><stop offset=".6" stop-color="#7C3AED" stop-opacity=".10"/><stop offset="1" stop-color="#070B1A" stop-opacity="0"/></radialGradient>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0A1024"/><stop offset="1" stop-color="#05070F"/></linearGradient>
<filter id="blur"><feGaussianBlur stdDeviation="1.6"/></filter></defs>
<rect width="108" height="108" fill="url(#bg)"/><rect width="108" height="108" fill="url(#glow)"/>
<g filter="url(#blur)" opacity=".55">{''.join(f'<path d="{p}" fill="none" stroke="url(#g)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>' for p in paths)}</g>
{''.join(f'<path d="{p}" fill="none" stroke="url(#g)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>' for p in paths)}
{''.join(f'<circle cx="{x}" cy="{y}" r="2.3" fill="#070B1A" stroke="url(#g)" stroke-width="1.5"/>' for x,y in nodes[:6])}
{''.join(f'<circle cx="{x}" cy="{y}" r="1.4" fill="#E0F2FE"/>' for x,y in nodes[6:])}
<circle cx="26" cy="28" r=".7" fill="#67E8F9" opacity=".7"/><circle cx="84" cy="84" r=".6" fill="#C084FC" opacity=".7"/><circle cx="86" cy="24" r=".5" fill="#93C5FD" opacity=".6"/>
</svg>'''
open('circuit.svg','w').write(svg)
