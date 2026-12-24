"""Curved armour for heads, helmets and chests: a surface given as S(a, v), and plates laid on it."""
import sys; sys.path[:0]=['/tmp/work/hum','/tmp/work/room']
from kit3 import *
import kit3
def polar(poly,n=720,soft=5):
    """outline points (x, z) round the middle → radius for an angle in turns (0 = +x, .25 = up), corners eased"""
    P=np.array(poly,float); Q=np.roll(P,-1,0); r=np.zeros(n)
    for i in range(n):
        t=2*math.pi*i/n; d=np.array([math.cos(t),math.sin(t)]); best=0
        for a,b in zip(P,Q):
            e=b-a; det=d[0]*-e[1]+d[1]*e[0]
            if abs(det)<1e-12: continue
            s=(a[0]*-e[1]+a[1]*e[0])/det; k=(d[0]*a[1]-d[1]*a[0])/det
            if s>0 and -1e-6<=k<=1+1e-6: best=max(best,s)
        r[i]=best
    k=np.exp(-.5*(np.arange(-24,25)/soft)**2); k/=k.sum(); r=np.convolve(np.concatenate([r[-24:],r,r[:24]]),k,'valid')
    return lambda a: float(np.interp((a%1)*n,np.arange(n+1),np.append(r,r[0])))
def mirror(pts): return pts+[(-x,z) for x,z in reversed(pts) if abs(x)>1e-9]
class Dome:
    """a head: v 0 = rim of the face opening, 1 = widest outline, 2 = middle of the back"""
    def __init__(s,c,sil,op,df,db,p=2.3,q=2.1,pb=2.0): s.c=Vector(c); s.sil=sil; s.op=op; s.df=df; s.db=db; s.p=p; s.q=q; s.pb=pb
    def y(s,a,r): return -s.df*max(0,1-min(1,r/s.sil(a))**s.p)**(1/s.q)
    def __call__(s,a,v):
        R=s.sil(a)
        if v<=1: r=s.op(a)+(R-s.op(a))*math.sin(v*math.pi/2)**.9 if v>0 else s.op(a); y=s.y(a,r)
        else: f=(v-1)*math.pi/2; r=R*math.cos(f)**(2/s.pb); y=s.db*math.sin(f)
        t=2*math.pi*a; return s.c+Vector((r*math.cos(t),y,r*math.sin(t)))
    def n(s,a,v): return norm(s,a,v,s.c)
def norm(S,a,v,c):
    c=Vector(c)
    h=1e-3; d=(S(a+h,v)-S(a-h,v)).cross(S(a,v+h)-S(a,v-h)); d=d.normalized() if d.length>1e-12 else (S(a,v)-c).normalized(); return d if d.dot(S(a,v)-c)>0 else -d
def mk(P,m,close=False,smooth=48,uv=None,flip=None,c=None):
    """grid of points → part, faces turned away from c"""
    bm=bmesh.new(); V=[[bm.verts.new(q) for q in r] for r in P]; n=len(P[0]); F={}
    for i in range(len(P)-1):
        for j in range(n if close else n-1): f=bm.faces.new((V[i][j],V[i+1][j],V[i+1][(j+1)%n],V[i][(j+1)%n])); 
    if uv:
        l=bm.loops.layers.uv.new('UVMap')
        for f in bm.faces:
            for x in f.loops: x[l].uv=uv(x.vert.co)
    if c is not None:
        c=Vector(c)
        if sum(f.calc_area()*(f.calc_center_median()-c).dot(f.normal if f.normal.length else Vector()) if not f.normal_update() else 0 for f in bm.faces)<0: bmesh.ops.reverse_faces(bm,faces=bm.faces)
    o=add(bm,m,0,smooth=smooth)
    if uv: o['fixeduv']=1
    return o
def dome(S,m,n=88,lip=.012,lipm='dark',front=10,back=12,gap=None):
    rows=[[S(j/n,0)+Vector((-(math.cos(2*math.pi*j/n))*.0,lip,0)) for j in range(n)],[S(j/n,0)+Vector((0,.0025,0)) for j in range(n)]]; mk(rows,lipm,True,c=None if 0 else S.c+Vector((0,5,0)))
    # the rim is rounded
    R=[]
    for d,o in((0,.0025),(.012,.0006),(.03,0)): R.append([S(j/n,d)+Vector((0,o,0)) for j in range(n)])
    R+=[[S(j/n,.03+.97*k/front) for j in range(n)] for k in range(1,front+1)]+[[S(j/n,1+.995*k/back) for j in range(n)] for k in range(1,back+1)]
    mk(R,m,True,c=S.c)
def glass(S,m,inset,n=72,k=12,bulge=0,uv=None,grow=0,flat=1):
    """the pane inside the opening"""
    P=[]
    for i in range(k+1):
        f=max(i/k,1e-3); r=[]
        for j in range(n):
            a=j/n; t=2*math.pi*a; R=(S.op(a)+grow)*f; y=S.y(a,R); y0=S.y(a,S.op(a)); r.append(S.c+Vector((R*math.cos(t),y0+(y-y0)*flat+inset-bulge*(1-f*f),R*math.sin(t))))
        P.append(r)
    return mk(P,m,True,c=S.c+Vector((0,.3,0)),uv=uv)
def plate(S,c,left,right,vs,off,m,nu=10,nv=10,bev=.0035,sink=.002,closed=False):
    """a raised plate: between a=left(v) and right(v), v from vs[0] to vs[1]"""
    A=lambda i,v:left(v)+(right(v)-left(v))*i
    vm=sum(vs)/2; q=[S(A(k/8,vm),vm) for k in range(9)]; w=sum((b-a).length for a,b in zip(q,q[1:])) 
    h=sum((S((left(a)+right(a))/2,a)-S((left(b)+right(b))/2,b)).length for a,b in zip(np.linspace(*vs,9),np.linspace(*vs,9)[1:]))
    def line(e,k): e=min(.3,e); return [0,0,e*.4,e]+[e+(1-2*e)*i/k for i in range(1,k)]+[1-e,1-e*.4,1,1]
    U,V=line(bev/w,nu),line(bev/h,nv); L=lambda i,n: -sink if i in(0,n) else off*.45 if i in(1,n-1) else off*.86 if i in(2,n-2) else off
    P=[]
    for i,v_ in enumerate(V):
        v=vs[0]+(vs[1]-vs[0])*v_; r=[]
        for j,u in enumerate(U): a=A(u,v); r.append(S(a,v)+norm(S,a,v,c)*min(L(i,len(V)-1),L(j,len(U)-1)))
        P.append(r)
    return mk(P,m,c=c,smooth=60)
def pw(*k):
    """piecewise straight function through (v, a) points"""
    x=[q[0] for q in k]; y=[q[1] for q in k]; return lambda v: float(np.interp(v,x,y))
class Chest:
    """superellipse sections (z, half width, half depth, y); a in turns (.75 = front), v = height"""
    def __init__(s,secs,e): s.S=np.array(secs,float); s.e=e
    def __call__(s,a,v):
        w,d,oy=(float(np.interp(v,s.S[:,0],s.S[:,k])) for k in(1,2,3)); t=2*math.pi*a; cx,sy=math.cos(t),math.sin(t); f=2/s.e; return Vector((w*math.copysign(abs(cx)**f,cx),oy+d*math.copysign(abs(sy)**f,sy),v))
    def a(s,x,v):
        """turn for a front point at x"""
        w=float(np.interp(v,s.S[:,0],s.S[:,1])); q=min(1,abs(x)/w)**(s.e/2); return .75+math.copysign(math.asin(q)/(2*math.pi),x)
