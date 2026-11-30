# SARA AI icon v4 (final direction): a hexagonal circuit "S" of five parallel tracks with nodes, on an iPhone-style
# glass tile. Cyan dominant, violet-pink towards the edges, two warm light flares.
import math, json
C=[(75,41),(75,31),(54,18.5),(33,31),(33,45),(75,63),(75,77),(54,89.5),(33,77),(33,67)]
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
def trim(p,a,b):
    p=list(p)
    def mv(P,Q,t): return (P[0]+(Q[0]-P[0])*t, P[1]+(Q[1]-P[1])*t)
    p[0]=mv(p[0],p[1],a/math.dist(p[0],p[1])); p[-1]=mv(p[-1],p[-2],b/math.dist(p[-1],p[-2])); return p
G=3.4
offs=[-2*G,-G,0,G,2*G]
trims=[(0,6),(2,4),(4,2),(6,0),(8,0)]
tracks=[trim(offset(C,o),a,b) for o,(a,b) in zip(offs,trims)]
def lerp(a,b,t): return (a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)
ends=[]
for t in tracks: ends+=[t[0],t[-1]]
# vias on the tracks (small rings) like the reference
vias=[lerp(tracks[1][2],tracks[1][3],.45), lerp(tracks[3][3],tracks[3][4],.5), lerp(tracks[2][4],tracks[2][5],.3), lerp(tracks[1][4],tracks[1][5],.62), lerp(tracks[3][6],tracks[3][7],.5), lerp(tracks[2][7],tracks[2][8],.35)]
P=["M"+" L".join(f"{x:.2f},{y:.2f}" for x,y in t) for t in tracks]
data={"paths":P,"ends":[[round(x,2),round(y,2)] for x,y in ends],"vias":[[round(x,2),round(y,2)] for x,y in vias]}
json.dump(data,open('/tmp/s4/s4.json','w'))
FLARES=[(76,29,4.2),(31,79.5,3.6)]
def flare(x,y,r):
    return (f'<circle cx="{x}" cy="{y}" r="{r*1.1}" fill="url(#fl)"/>'
            f'<path d="M{x},{y-r*1.3} Q{x+.3},{y-.3} {x+r*1.3},{y} Q{x+.3},{y+.3} {x},{y+r*1.3} Q{x-.3},{y+.3} {x-r*1.3},{y} Q{x-.3},{y-.3} {x},{y-r*1.3}Z" fill="#FFEDD5"/>')
def svg(size=432, fullbleed=False, mscale=0.9):
    defs=f'''<defs>
<linearGradient id="g" x1="54" y1="18" x2="54" y2="90" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#5EEAFF"/><stop offset=".45" stop-color="#22D3EE"/><stop offset=".7" stop-color="#818CF8"/><stop offset="1" stop-color="#E879F9"/></linearGradient>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14307A"/><stop offset=".5" stop-color="#0A1540"/><stop offset="1" stop-color="#2B1466"/></linearGradient>
<radialGradient id="glow" cx="54" cy="54" r="40" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#2563EB" stop-opacity=".45"/><stop offset=".6" stop-color="#4338CA" stop-opacity=".15"/><stop offset="1" stop-color="#05070F" stop-opacity="0"/></radialGradient>
<linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7DD3FC"/><stop offset=".45" stop-color="#3B82F6"/><stop offset=".75" stop-color="#8B5CF6"/><stop offset="1" stop-color="#F0ABFC"/></linearGradient>
<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E0F2FE" stop-opacity=".30"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="wave" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#22D3EE" stop-opacity=".22"/><stop offset="1" stop-color="#C084FC" stop-opacity=".22"/></linearGradient>
<radialGradient id="fl"><stop offset="0" stop-color="#FDBA74" stop-opacity=".95"/><stop offset=".4" stop-color="#FB923C" stop-opacity=".35"/><stop offset="1" stop-color="#FB923C" stop-opacity="0"/></radialGradient>
<filter id="bl" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.8"/></filter>
<clipPath id="clip"><rect x="6" y="6" width="96" height="96" rx="26"/></clipPath></defs>'''
    if fullbleed:
        tile='<rect width="108" height="108" fill="url(#bg)"/><rect width="108" height="108" fill="url(#glow)"/><path d="M0,56 C14,40 30,18 56,0 L0,0Z" fill="url(#sheen)"/><path d="M0,108 L0,80 C20,66 34,70 46,84 C58,98 84,96 108,78 L108,108Z" fill="url(#wave)"/>'
    else:
        tile=('<rect x="6" y="6" width="96" height="96" rx="26" fill="url(#bg)"/><rect x="6" y="6" width="96" height="96" rx="26" fill="url(#glow)"/>'
              '<g clip-path="url(#clip)"><path d="M6,58 C20,42 34,20 58,6 L6,6Z" fill="url(#sheen)"/><path d="M6,102 L6,82 C24,68 36,72 48,86 C60,100 84,98 102,80 L102,102Z" fill="url(#wave)"/></g>'
              '<rect x="6.6" y="6.6" width="94.8" height="94.8" rx="25.4" fill="none" stroke="url(#rim)" stroke-width="1.4"/>')
    glow=''.join(f'<path d="{p}" fill="none" stroke="url(#g)" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"/>' for p in P)
    lines=''.join(f'<path d="{p}" fill="none" stroke="url(#g)" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"/>' for p in P)
    nodes=''.join(f'<circle cx="{x}" cy="{y}" r="1.7" fill="#0A1540" stroke="url(#g)" stroke-width="1.15"/>' for x,y in data['ends'])
    vs=''.join(f'<circle cx="{x}" cy="{y}" r="1.6" fill="#0A1540" stroke="url(#g)" stroke-width="1.2"/>' for x,y in data['vias'])
    fl=''.join(flare(*f) for f in FLARES)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="{size}" height="{size}">{defs}{tile}'
            f'<g transform="translate(54 54) scale({mscale}) translate(-54 -54)"><g filter="url(#bl)" opacity=".75">{glow}</g>{lines}{nodes}{vs}{fl}</g></svg>')
if __name__=='__main__':
    open('/tmp/s4/icon.svg','w').write(svg())
