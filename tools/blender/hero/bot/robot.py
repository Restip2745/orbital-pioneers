"""The ark's maintenance robot: hard shells over actuators, on the crew's own skeleton (1.80 m, a man's limb lengths).

NASA-punk: smooth painted shells where something needs protecting, woven covers over whatever bends,
bare actuators where they do the work, labels and handholds where a technician would want them.
The head and collar follow the robots' portraits; the body is long, plain and slim."""
import sys; sys.path[:0]=['/tmp/work/hum','/tmp/work/room']
import char as CH
from human import *
from people import body_of
import glb
from kit3 import *
import kit3
from decals import RECT
kit3.MATS['visor']=((.01,.011,.013),0,.08,0); kit3.MATS['lens']=((.6,.85,1),0,.2,1)
p=body_of('M'); H=dict(zip(CH.BONES,[Vector(h) for h in CH.heads(p)]))
class bone:
    def __init__(s,b): s.b=b
    def __enter__(s): GROUP.append(s.b)
    def __exit__(s,*a): GROUP.pop()
def fr(a,b,x):
    z=(b-a).normalized(); x=(x-z*x.dot(z)).normalized(); y=z.cross(x); m=Matrix.Identity(4)
    for i,c in enumerate((x,y,z)): m.col[i][:3]=c
    m.col[3][:3]=a; return at(m=m)
def loft(secs,m,n=30,e=2.6,cap=True,arc=None,b=0):
    """a shell through superellipse sections (z, half width, half depth, y offset[, x offset]); arc: part of the way round, in turns"""
    bm=bmesh.new(); R=[]; a0,a1=arc or (0,1); k=n if arc is None else n+1
    # rounded lead-in and lead-out so ends catch the light
    S=[tuple(s)+(0,)*(5-len(s)) for s in secs]
    f,l=S[0],S[-1]; dz=1 if l[0]>f[0] else -1; c=.005
    S=[(f[0],f[1]-c,f[2]-c,f[3],f[4]),(f[0]+dz*c*.35,f[1]-c*.3,f[2]-c*.3,f[3],f[4]),(f[0]+dz*c,)+f[1:]]+[tuple(a+(b-a)*k/4 for a,b in zip(P_,Q_)) for P_,Q_ in zip([(f[0]+dz*c,)+f[1:]]+S[1:-1],S[1:-1]+[(l[0]-dz*c,)+l[1:]]) for k in(1,2,3,4)][:-1]+[(l[0]-dz*c,)+l[1:],(l[0]-dz*c*.35,l[1]-c*.3,l[2]-c*.3,l[3],l[4]),(l[0],l[1]-c,l[2]-c,l[3],l[4])]
    for z,w,d,oy,ox in S:
        r=[]
        for i in range(k):
            t=2*math.pi*(a0+(a1-a0)*i/n); cx,sy=math.cos(t),math.sin(t); r.append(bm.verts.new((ox+w*math.copysign(abs(cx)**(2/e),cx),oy+d*math.copysign(abs(sy)**(2/e),sy),z)))
        R.append(r)
    for a,bb in zip(R,R[1:]):
        for i in range(k if arc is None else k-1): bm.faces.new((a[i],a[(i+1)%k],bb[(i+1)%k],bb[i]))
    if arc is not None: bmesh.ops.solidify(bm,geom=bm.faces[:],thickness=.004)
    elif cap: bm.faces.new(R[0][::-1]); bm.faces.new(R[-1])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); return add(bm,m,0,smooth=50)
def ball(c,rx,ry,rz,m,n=24,e=1.0,th=(0,1),ph=(0,1)):
    """superellipsoid patch; th: from the top down, ph: round from the front (-y), both in turns"""
    def f(u,v):
        t=math.pi*(th[0]+(th[1]-th[0])*u); q=2*math.pi*(ph[0]+(ph[1]-ph[0])*v); S=lambda x:math.copysign(abs(x)**e,x); r=S(math.sin(t)); return (c[0]+rx*r*S(math.sin(q)),c[1]-ry*r*S(math.cos(q)),c[2]+rz*S(math.cos(t)))
    o=sheet(f,n,n*2,m); bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    cc=sum((v.co for v in bm.verts),Vector())/len(bm.verts); C=XF[-1]@Vector(c)
    if sum((f_.calc_center_median()-C).dot(f_.normal) for f_ in bm.faces)<0: bmesh.ops.reverse_faces(bm,faces=bm.faces)
    bm.to_mesh(o.data); bm.free(); o.data.set_sharp_from_angle(angle=1); return o
from shells import *
kit3.MATS['seat']=((.05,.054,.06),0,.75,0); kit3.MATS['foil']=((.55,.36,.12),1,.36,0)
PX=.166/350
def head():
    """the face of the crew's robot portraits: oval shell, black screen from brow to chin, brow and chin plates"""
    c=RH['Head']+Vector((0,-.020,.082)); k=lambda pts: mirror([(x*PX,z*PX) for x,z in pts])
    sil=polar(k([(0,262),(60,256),(112,226),(150,172),(170,110),(176,40),(170,-60),(156,-140),(120,-205),(72,-250),(0,-255)]),soft=14); op=polar(k([(0,186),(75,184),(122,164),(146,122),(148,-20),(138,-132),(96,-196),(0,-200)]),soft=5)
    S=Dome(c,sil,op,.098,.104)
    kit3.MATS['face']=((.004,.004,.005),0,.06,0)
    with bone('Head'):
        dome(S,'white')
        glass(S,'face',.006,uv=lambda q:((XF[-1]@q-c).x/.17+.5,(XF[-1]@q-c).z/.17+.5)); glass(S,'dark',.03)
        # brow plate dips into the opening in the middle and runs back over the crown; its two flanks
        W=pw((-.28,.036),(0,.052),(.16,.062),(1,.058),(1.7,.10)); plate(S,c,lambda v:.25-W(v),lambda v:.25+W(v),(-.0,1.62),.0045,'white',12,22)
        ball((c.x,S.y(.25,.075)+c.y+.004,c.z+.078),.0325,.008,.0135,'white',14,.45)
        for s in(-1,1):
            f=(lambda a:a) if s>0 else (lambda a:.5-a); g=lambda l,r:(lambda v:f(l(v)),lambda v:f(r(v)))
            plate(S,c,*g(pw((0,.115),(1.6,.09)),pw((0,.186),(1,.182),(1.6,.14))),(.10,1.55),.0028,'white',9,18)       # flank of the brow
            plate(S,c,*g(pw((0,-.125),(1,-.12),(1.5,-.13)),pw((0,-.012),(1.5,-.02))),(.12,1.45),.0028,'white',9,14)     # jaw
            plate(S,c,*g(pw((0,.0),(1.5,.0)),pw((0,.104),(1.5,.08))),(.12,.86),.0022,'white',9,8)
            X=c.x+s*.0835
            cyl(.030,.016,X,c.y+.012,c.z-.012,'X','grey',36,.003); cyl(.0245,.026,X,c.y+.012,c.z-.012,'X','white',36,.005); cyl(.013,.029,X,c.y+.012,c.z-.012,'X','dark',28,.002)
            box(.010,.034,.050,X-s*.004,c.y+.012,c.z-.030,'grey',.004); bolt(X+s*.0145,c.y+.012,c.z-.012,'X',.004)
        # chin
        T=pw((0,.036),(.5,.045),(1,.032),(1.2,.02)); plate(S,c,lambda v:.75-T(v),lambda v:.75+T(v),(-.0,1.15),.007,'white',9,12); ball((c.x,S.y(.75,.09)+c.y+.004,c.z-.0905),.021,.007,.008,'white',12,.45)
        box(.026,.004,.0035,c.x,S.y(.75,.108)+c.y-.0065,c.z-.109,'dark',.001)
        loft_([(-.122,.050,.054,.022),(-.095,.060,.066,.016)],'dark',c)
def loft_(secs,m,c):
    with at((c.x,c.y,c.z)): loft(secs,m,30,2.4)
# The robot stands more upright than a person: its neck rises straight out of the collar, so the head
# never hangs in front of it. H keeps the human places, which the suit uses.
RH={k:v.copy() for k,v in H.items()}; RH['Neck']=Vector((0,.004,1.500)); RH['Head']=Vector((0,-.006,1.590))
for _s in 'LR': RH['Eye_'+_s]=H['Eye_'+_s]+RH['Head']-H['Head']
class Surf:
    """a limb or trunk as rounded sections (v, half width, half depth, y[, x]), smooth between them; a in turns, v along"""
    def __init__(s,secs,e=2.3):
        s.S=np.array([tuple(q)+(0,)*(5-len(q)) for q in secs],float); s.e=e; x=s.S[:,0]; h=np.diff(x); d=np.diff(s.S,axis=0)/h[:,None]; m=np.zeros_like(s.S); m[0]=d[0]; m[-1]=d[-1]
        for i in range(1,len(x)-1): p=d[i-1]*d[i]; w=(2*h[i]+h[i-1],h[i]+2*h[i-1]); m[i]=np.where(p>0,(w[0]+w[1])/(w[0]/np.where(p>0,d[i-1],1)+w[1]/np.where(p>0,d[i],1)),0)
        s.m=m
    def sec(s,v):
        x=s.S[:,0]; i=int(np.clip(np.searchsorted(x,v)-1,0,len(x)-2)); h=x[i+1]-x[i]; t=(v-x[i])/h
        if t<0: return s.S[i]+s.m[i]*(v-x[i])
        if t>1: return s.S[i+1]+s.m[i+1]*(v-x[i+1])
        return (2*t**3-3*t*t+1)*s.S[i]+(t**3-2*t*t+t)*h*s.m[i]+(3*t*t-2*t**3)*s.S[i+1]+(t**3-t*t)*h*s.m[i+1]
    def __call__(s,a,v):
        _,w,d,oy,ox=s.sec(v); t=2*math.pi*a; c,q=math.cos(t),math.sin(t); f=2/s.e; return Vector((ox+w*math.copysign(abs(c)**f,c),oy+d*math.copysign(abs(q)**f,q),v))
    def n(s,a,v):
        h=2e-3; d=(s(a+h,v)-s(a-h,v)).cross(s(a,v+h)-s(a,v-h)); return d.normalized() if d.length>1e-12 else Vector((0,0,-1))
    def x(s,x,v,side=.75):
        """turn of the point of the front (or back) at x"""
        w=s.sec(v)[1]; q=min(1,abs(x)/w)**(s.e/2); k=math.asin(q)/(2*math.pi); return side+math.copysign(k,x)*(1 if side>.5 else -1)
def bump(a,c,w):
    """1 at turn c, falling smoothly to 0 at c ± w"""
    d=abs((a-c+.5)%1-.5)/w; return 0. if d>=1 else (1+math.cos(math.pi*d))/2
def fn(f): return f if callable(f) else (lambda *_:f)
def shell(S,m,v0,v1,a0=None,a1=None,off=.004,r=.012,bev=.0028,sink=.003,nu=28,nv=16):
    """a painted cover on S between v0(a) and v1(a): all the way round, or from a0 to a1 with round corners"""
    nu,nv=max(8,round(nu*.72)),max(3,round(nv*.6)); v0,v1=fn(v0),fn(v1); full=a0 is None; A0,A1=(0.,1.) if full else (a0,a1); am,vm=(A0+A1)/2,(v0((A0+A1)/2)+v1((A0+A1)/2))/2
    if full: U=[i/nu for i in range(nu)]
    else:
        q=[S(A0+(A1-A0)*k/24,vm) for k in range(25)]; W=sum((b-a).length for a,b in zip(q,q[1:])); R=[bev*.35,bev]+[bev+(r-bev)*k/4 for k in(1,2,3,4) if r>bev*1.5]; e=max(R)/W; R=[x/W for x in R]; U=[0,0]+R+[e+(1-2*e)*i/nu for i in range(1,nu)]+[1-x for x in reversed(R)]+[1,1]
    lift=lambda i,n:-sink if i in(0,n) else off*.4 if i in(1,n-1) else off*.84 if i in(2,n-2) else off
    P=[]; H_=v1(am)-v0(am); e=min(.3,bev/H_); V=[0,0,e*.35,e]+[e+(1-2*e)*i/nv for i in range(1,nv)]+[1-e,1-e*.35,1,1]
    for j,w in enumerate(V):
        row=[]
        for i,u in enumerate(U):
            a=A0+(A1-A0)*u; lo,hi=v0(a),v1(a)
            if not full and r>0:
                d=min(u,1-u)*W
                if d<r: k=min((hi-lo)*.48,r-math.sqrt(max(0,r*r-(r-d)**2))); lo+=k; hi-=k
            v=lo+(hi-lo)*w; row.append(S(a,v)+S.n(a,v)*min(lift(j,len(V)-1),off if full else lift(i,len(U)-1)))
        P.append(row)
    return mk(P,m,full,smooth=62,c=S(0.,vm)*.5+S(.5,vm)*.5)
def label(S,a,v,w,h,rect,off,turn=0,n=8):
    """a printed label that follows S; a, v its middle, turn: quarter turns"""
    bm=bmesh.new(); l=bm.loops.layers.uv.new('UVMap'); T_=np.linspace(-.2,.2,401); C_=[S(a+t,v) for t in T_]; D_=np.concatenate([[0],np.cumsum([(q-p).length for p,q in zip(C_,C_[1:])])]); D_-=D_[200]; G=[] # turns by true length along the section
    for i in range(n+1):
        for j in range(n+1): x,y=(i/n-.5)*w,(j/n-.5)*h; aa,vv=a+float(np.interp(x,D_,T_)),v+y; G.append(bm.verts.new(S(aa,vv)+S.n(aa,vv)*(off+.0006)))
    f=lambda i,j:G[i*(n+1)+j]
    for i in range(n):
        for j in range(n):
            q=bm.faces.new((f(i,j),f(i+1,j),f(i+1,j+1),f(i,j+1)))
            for lo,(p,t) in zip(q.loops,((i,j),(i+1,j),(i+1,j+1),(i,j+1))):
                p,t=p/n,t/n
                for _ in range(turn): p,t=t,1-p
                lo[l].uv=(rect[0]+(rect[2]-rect[0])*p,1-(rect[3]+(rect[1]-rect[3])*t))
    bm.normal_update(); c=S(0.,v)*.5+S(.5,v)*.5
    if sum((q.calc_center_median()-c).dot(q.normal) for q in bm.faces)<0: bmesh.ops.reverse_faces(bm,faces=bm.faces)
    o=add(bm,'decal',0,smooth=60); o['fixeduv']=1; return o
def tubeof(S,m,v0,v1,off=0,n=40,nv=20,close=False):
    """the plain surface of S, for cores and woven covers"""
    P=[[S(i/n,v0+(v1-v0)*j/nv)+S.n(i/n,v0+(v1-v0)*j/nv)*(off(v0+(v1-v0)*j/nv) if callable(off) else off) for i in range(n)] for j in range(nv+1)]
    if close: P=[[sum(P[0],Vector())/n]*n]+P+[[sum(P[-1],Vector())/n]*n]
    vm=(v0+v1)/2; return mk(P,m,True,smooth=70,c=S(0.,vm)*.5+S(.5,vm)*.5)
def soft(v):
    """weights of the woven covers at the neck and waist, by height"""
    B=CH.BONES.index; j=np.zeros((len(v),4),int); w=np.zeros((len(v),4))
    for keys,sel in(((('Hips',1.035),('Spine1',1.085),('Spine2',1.14),('Chest',1.20)),v[:,2]<1.35),((('Chest',1.490),('Neck',1.528),('Head',1.570)),v[:,2]>=1.35)):
        z=np.array([k[1] for k in keys]); I=np.nonzero(sel)[0]; t=np.clip(np.interp(v[I,2],z,np.arange(len(z))),0,len(z)-1); i=np.minimum(t.astype(int),len(z)-2); f=t-i; f=f*f*(3-2*f); b=np.array([B(k[0]) for k in keys]); j[I,0]=b[i]; j[I,1]=b[i+1]; w[I,0]=1-f; w[I,1]=f
    return j,w
def neck():
    """one woven sleeve from under the collar to inside the skull; it bends, so nothing can come apart"""
    # (height, half width, half depth, y): spreads into the shoulders below
    S=Surf([(1.435,.150,.082,.018),(1.462,.128,.078,.016),(1.485,.092,.070,.012),(1.505,.066,.061,.007),(1.525,.0535,.055,.001),(1.55,.0505,.053,-.003),(1.575,.0525,.056,-.006),(1.610,.050,.052,-.008)],2.15)
    fold=lambda v:.0012*math.sin((v-1.515)*2*math.pi/.0155)*max(0,min(1,(v-1.512)/.01,(1.585-v)/.01))
    with bone('cloth'):
        tubeof(S,'seat',1.435,1.610,fold,44,66)
        # the loom that serves the head runs down either side, as in the portraits
        for s in(-1,1):
            for a,r in((.055,.0046),(.09,.0038),(.02,.0034)):
                q=[]
                for i in range(15): v=1.504+.086*i/14; aa=a if s>0 else .5-a; q.append(S(aa,v)+S.n(aa,v)*r*.75)
                tube(q,r,'rubber',8,.01)
    with bone('Chest'):
        R=Surf([(1.498,.077,.069,.009),(1.516,.066,.063,.004)],2.15); shell(R,'grey',1.500,1.512,off=.003,nu=48,nv=3,bev=.002)
CS=Surf([(-.035,.104,.080,.002),(.0,.116,.093,0),(.06,.130,.105,-.001),(.13,.1405,.112,-.002),(.19,.1395,.111,-.001),(.235,.130,.103,.001),(.27,.112,.090,.004),(.292,.092,.078,.008)],3.1)
def torso():
    """one plain breast shell under a collar piece with the portraits' notch; dark flanks; a flat pack"""
    c=H['Chest']; S=CS
    with bone('Chest'),at((0,c.y-.004,c.z)):
        tubeof(S,'dark',-.03,.285,-.003,44,16,True)
        seam=lambda a:.212-.017*bump(a,.75,.085)
        shell(S,'white',lambda a:-.018+.030*(1-bump(a,.75,.30)),seam,.515,.985,.0065,.030,nu=54,nv=30)
        shell(S,'white',lambda a:seam(a)+.0035,lambda a:.283-.030*bump(a,.75,.040)-.012*(1-bump(a,.75,.42)),.555,.945,.0065,.016,nu=60,nv=12)
        # back
        shell(S,'white',lambda a:-.008+.02*(1-bump(a,.25,.3)),.262,.045,.455,.005,.028,nu=36,nv=22)
        for s in(-1,1):
            # service hatch in the flank, vent slots below the arm
            m=.0 if s>0 else .5
            for i in range(4): shell(S,'grey',.060+i*.017,.069+i*.017,m-.032,m+.032,.001,.004,bev=.0012,nu=8,nv=3)
            bolt(s*.046,S(S.x(.046,.250),.250).y-.0068,.250,'Y',.0042); bolt(s*.088,S(S.x(.088,.236),.236).y-.0066,.236,'Y',.0042)
            # strap over the root of the neck, hinged at the front as in the portraits
            def pad(a,v,s=s):
                t=(v-.5)*math.radians(176); w=(a-.5)*s; r=.066*(1-.42*(a if s>0 else 1-a)); return Vector((s*.100+(a-.5)*.060,.004+.094*math.sin(t),.236+r*math.cos(t)))
            pc=(s*.100,0,.18); plate(pad,pc,lambda v:0,lambda v:1,(0,1),.0065,'white',10,24,.0045); plate(pad,pc,lambda v:.02,lambda v:.98,(.02,.98),-.004,'dark',8,18,.004,0)
            box(.026,.009,.016,s*.100,-.1005,.234,'dark',.003); cyl(.0042,.030,s*.100,-.1035,.243,'X','steel',12,.001)
            # shoulder actuator
            cyl(.047,.030,s*.142,-.001-.0,.245,'X','dark',36,.005); cyl(.040,.044,s*.142,-.001,.245,'X','steel',36,.004)
        # labels: its number where a hull technician reads it, and what is behind the shell
        label(S,S.x(.066,.165),.165,.044,.022,RECT['n1'],.0065); label(S,S.x(-.072,.020),.026,.040,.010,RECT['volt'],.0065)
        # flat pack: battery and radiator, foil round the edge, a yellow handhold on top
        box(.196,.034,.200,0,.118,.142,'foil',.012,seg=3); box(.206,.030,.092,0,.138,.198,'white',.013,seg=4); box(.206,.030,.092,0,.138,.100,'white',.013,seg=4)
        for i in range(9): box(.150,.007,.0042,0,.1545,.072+i*.0068,'steel',.001)
        for s in(-1,1): box(.007,.009,.064,s*.080,.1545,.099,'grey',.002); [bolt(s*.090,.1545,z,'Y',.004) for z in(.066,.134,.166,.232)]
        decal(-.045,.153,.212,.056,.014,RECT['hand'],'+Y'); decal(.052,.153,.205,.050,.025,RECT['n1'],'+Y'); box(.05,.004,.014,-.045,.1535,.182,'dark',.0015)
        tube([(-.058,.150,.236),(-.058,.176,.250),(.058,.176,.250),(.058,.150,.236)],.0062,'yellow',12,.018)
        for s in(-1,1): tube([(s*.070,.128,.052),(s*.074,.130,.008),(s*.060,.088,-.030)],.0075,'rubber',10,.03); cyl(.0105,.012,s*.070,.128,.050,'Z','steel',16,.0015)
def waist():
    """abdomen: a woven cover, plain, over the spine's actuators; then the hip frame"""
    y=H['Spine2'].y; h=H['Hips']
    S=Surf([(1.015,.088,.068,.010),(1.05,.086,.066,.012),(1.09,.088,.067,.014),(1.13,.095,.072,.016),(1.17,.104,.080,.019),(1.20,.110,.086,.020)],2.6)
    fold=lambda v:-.0012*(abs(math.sin((v-1.04)*math.pi/.040))**10)*max(0,min(1,(v-1.03)/.02,(1.165-v)/.02))
    with bone('cloth'):
        tubeof(S,'seat',1.015,1.20,fold,44,40)
        for s in(-1,1): tube([S(.25-s*.10,1.03+.15*i/12)+S.n(.25-s*.10,1.03+.15*i/12)*.004 for i in range(13)],.0062,'rubber',10,.01)
    with bone('Hips'),at((0,h.y,0)):
        P=Surf([(.925,.040,.050,.004),(.95,.062,.066,.004),(.985,.078,.077,.004),(1.02,.092,.078,.006),(1.047,.092,.074,.008)],2.8)
        tubeof(P,'dark',.925,1.045,0,36,10,True); shell(P,'grey',1.030,1.0435,off=.004,nu=48,nv=3,bev=.002)
        shell(P,'grey',lambda a:.947+.02*(1-bump(a,.75,.2)),1.024,.60,.90,.004,.018,nu=20,nv=10); shell(P,'grey',.955,1.024,.10,.40,.004,.018,nu=20,nv=10)
        label(P,.75,1.004,.048,.012,RECT['hazard'],.004); cyl(.0085,.006,0,P(.75,.972).y-.005,.972,'Y','steel',20,.0015)
def arm(s):
    U,F,T,W=(H[k+'_'+s] for k in('UpperArm','Forearm','Twist','Hand')); hx=(F-U).cross(W-F).normalized(); k=1 if s=='L' else -1; o=.5 if k>0 else 0. # the turn that faces outward
    with bone('Clavicle_'+s):
        c=U+Vector((-k*.052,.002,.002)); cyl(.043,.032,c.x,c.y,c.z,'X','steel',32,.004)
    with bone('UpperArm_'+s),fr(U,F,hx):
        L=(F-U).length; R=.0640
        body=Surf([(0,R,R,0),(.05,.0615,.0625,0),(.10,.0545,.0565,0),(.16,.0480,.0510,0),(L-.03,.0425,.0465,0)],2.2)
        class Cap:
            # a round shoulder that runs into the arm
            def __call__(z,a,v):
                if v>=0: return body(a,v)
                t=2*math.pi*a; r=R*math.sqrt(max(0,1-(v/R)**2)); f=2/2.2; c_,s_=math.cos(t),math.sin(t); return Vector((r*math.copysign(abs(c_)**f,c_),r*math.copysign(abs(s_)**f,s_),v))
            def n(z,a,v): return body.n(a,v) if v>=0 else z(a,v).normalized()
        C=Cap(); P=[[C(i/42,-R*math.cos(math.pi/2*j/11))+C.n(i/42,-R*math.cos(math.pi/2*j/11))*.004 for i in range(42)] for j in range(0,12)]
        hem=lambda a:.086+.016*bump(a,o,.3)
        for t in np.linspace(.05,1,9): P.append([body(i/42,(hem(i/42)-.002)*t)+body.n(i/42,(hem(i/42)-.002)*t)*(.004 if t<1 else .0035) for i in range(42)])
        P.append([body(i/42,hem(i/42))+body.n(i/42,hem(i/42))*.0015 for i in range(42)]); P.append([body(i/42,hem(i/42))-body.n(i/42,hem(i/42))*.004 for i in range(42)])
        mk(P,'white',True,smooth=62,c=Vector((0,0,.02)))
        tubeof(body,'dark',.02,L-.02,-.0035,28,8,True)
        shell(body,'white',lambda a:hem(a)+.0035,lambda a:L-.040-.024*bump(a,.75,.30)+.010*bump(a,.25,.25),off=.004,nu=56,nv=16)
        shell(body,'orange',lambda a:hem(a)+.012,lambda a:hem(a)+.0185,off=.0046,nu=56,nv=3,bev=.0004,sink=0)
        # actuator bolts on the turn of the shoulder
        for a in(.68,.82): v=.018; P0=body(a,v)+body.n(a,v)*.004; cyl(.0045,.004,P0.x,P0.y,P0.z,'Y','steel',6,.001)
        # elbow: a woven boot over the actuator, its end caps bare
        ball((0,0,L),.0405,.0425,.0425,'seat',12); 
        for q in(-1,1): cyl(.027,.012,q*.0385,0,L,'X','dark',30,.003); cyl(.0155,.006,q*.0455,0,L,'X','steel',24,.0015); cyl(.005,.004,q*.0485,0,L,'X','dark',6,.0005)
    L=(W-F).length; B=Surf([(.0,.0425,.0455,0),(.05,.0480,.0510,0),(.10,.0475,.0500,0),(.16,.0415,.0430,0),(.21,.0345,.0355,0),(L-.02,.0300,.0310,0)],2.2)
    with bone('Forearm_'+s),fr(F,W,hx):
        tubeof(B,'dark',.02,.13,-.0035,28,6,True); shell(B,'white',lambda a:.016+.034*bump(a,.75,.33),.1235,off=.004,nu=56,nv=14)
        label(B,o,.088,.030,.015,RECT['n1'],.004,2)
    with bone('Twist_'+s),fr(F,W,hx):
        tubeof(B,'dark',.118,L-.022,-.0115,24,6,True)
        # the lower cover is open on the inside, where the two finger actuators run
        shell(B,'white',.127,L-.034,o-.36,o+.36,.004,.016,nu=40,nv=14); shell(B,'grey',.127,.137,o+.375,o+.625,.003,.003,nu=12,nv=3); shell(B,'grey',L-.044,L-.034,o+.375,o+.625,.003,.003,nu=12,nv=3)
        for q in(-1,1):
            a=o+.5+q*.05; u,w=B(a,.150),B(a,L-.03); u,w=u-B.n(a,.15)*.007,w-B.n(a,L-.03)*.006; tube([u,u.lerp(w,.62)],.0078,'grey',14); tube([u,w],.0042,'metal',10)
        with at((0,0,0)): loft([(L-.036,.0275,.0285,0),(L-.012,.0255,.0265,0)],'seat',28,2.1); loft([(L-.018,.0285,.0290,0),(L-.008,.0285,.0290,0)],'steel',30,2.1)
    M=H['F31_'+s]; ac=(H['F51_'+s]-H['F21_'+s]).normalized()
    with bone('Hand_'+s),fr(W,M,ac):
        l=(M-W).length; loft([(-.004,.0235,.0185,0),(.012,.0265,.0170,0),(.035,.0375,.0180,0),(l-.010,.0420,.0160,0)],'dark',28,3.0)
        for q in(-1,1):
            H_=Surf([(.014,.0245,.0165,0),(.035,.0360,.0178,0),(l-.012,.0405,.0160,0)],3.0); side=.25 if q>0 else .75
            shell(H_,'white' if q*k<0 else 'rubber',.018,l-.014,side-.19,side+.19,.0028,.010,nu=14,nv=8)
    for f in range(1,6):
        P=[H[f'F{f}{j}_{s}'] for j in(1,2,3)]; P.append(P[2]+(P[2]-P[1]).normalized()*.024); r=.0100 if f>1 else .0115; r*=.9 if f==5 else 1
        for j in range(3):
            with bone(f'F{f}{j+1}_{s}'),fr(P[j],P[j+1],ac if f>1 else hx):
                l=(P[j+1]-P[j]).length; cyl(r*.80,r*1.75,0,0,0,'X','steel',16,.0012); loft([(r*.35,r*.84,r*.84,0),(l*.5,r*.93,r*.92,0),(l-(r*.45 if j<2 else 0),r*.80,r*.78,0)],'dark' if j<2 else 'rubber',16,2.4)
                if j<2 and l>.02 and f>1:
                    Q=Surf([(r*.5,r*.88,r*.88,0),(l*.5,r*.95,r*.94,0),(l-r*.5,r*.84,r*.82,0)],2.4); e=.25 if k<0 else .75; shell(Q,'grey',r*.75,l-r*.7,e-.17,e+.17,.0012,.003,bev=.0008,sink=.001,nu=8,nv=4)
def leg(s):
    T,K,A,O=(H[k+'_'+s] for k in('Thigh','Shin','Foot','Toe')); k=1 if s=='L' else -1; X=Vector((1,0,0)); o=0. if k>0 else .5
    out=lambda x:x if k>0 else .5-x # a turn counted from outside, .25 = front
    def side(S,m,v0,v1,a,b,*r,**q): shell(S,m,v0,v1,*((a,b) if k>0 else (.5-b,.5-a)),*r,**q)
    with bone('Hips'):
        cyl(.047,.052,T.x-k*.030,T.y,T.z,'X','steel',36,.004); cyl(.051,.030,T.x-k*.024,T.y,T.z,'X','dark',36,.005)
    with bone('Thigh_'+s):
        ball(T+Vector((k*.012,0,0)),.055,.054,.056,'dark',14); cyl(.036,.014,T.x+k*.062,T.y,T.z,'X','grey',36,.004); cyl(.021,.008,T.x+k*.069,T.y,T.z,'X','steel',28,.0015)
        for i in range(6): t=i*math.pi/3; cyl(.0032,.004,T.x+k*.0695,T.y+.028*math.cos(t),T.z+.028*math.sin(t),'X','steel',6,.0006)
        with fr(T,K,X):
            L=(K-T).length; S=Surf([(.0,.050,.056,.0),(.05,.0600,.0670,.002),(.12,.0665,.0740,.005),(.20,.0640,.0710,.006),(.30,.0545,.0600,.004),(L-.03,.0465,.0500,0)],2.3)
            tubeof(S,'dark',.0,L-.03,-.0045,32,12,True)
            top=lambda a:.052+.062*bump(a,out(.42),.36); low=lambda a:L-.040-.040*bump(a,out(.25),.20)
            side(S,'white',top,low,-.27,.44,.005,.022,nu=48,nv=30)
            side(S,'grey',lambda a:.135,lambda a:L-.080,.460,.71,.003,.018,nu=18,nv=20)
            v=.135; label(S,out(.02),v+.02,.046,.012,RECT['volt'],.005,2)
            # knee actuator
            cyl(.0400,.076,0,0,L,'X','dark',36,.004)
            for q in(-1,1): cyl(.0315,.010,q*.0415,0,L,'X','grey',36,.003); cyl(.0165,.005,q*.0480,0,L,'X','steel',26,.0012); cyl(.0055,.004,q*.0505,0,L,'X','dark',6,.0005)
    with bone('Shin_'+s),fr(K,A,X):
        L=(A-K).length; S=Surf([(-.045,.030,.034,.008),(-.02,.0405,.0480,.006),(.02,.0455,.0540,.004),(.08,.0480,.0545,.002),(.18,.0430,.0480,.002),(.29,.0345,.0385,.002),(L-.04,.0300,.0340,.002)],2.3)
        C=Surf([(.02,.031,.034,.0),(.10,.033,.036,-.004),(.28,.026,.029,0),(L-.02,.022,.025,0)],2.3); tubeof(C,'dark',.02,L-.02,0,24,8,True)
        # kneecap, then one long shin cover
        shell(S,'white',lambda a:-.036+.02*(1-bump(a,.25,.3)),lambda a:.056-.016*(1-bump(a,.25,.2)),.115,.385,.006,.026,nu=22,nv=16)
        shell(S,'white',lambda a:.0595-.016*(1-bump(a,.25,.2)),L-.052,-.055,.555,.0045,.020,nu=36,nv=30)
        # calf actuators
        for q in(-1,1):
            x=q*.0235; cyl(.0165,.150,x,-.028,.150,'Z','dark',26,.004); cyl(.0175,.012,x,-.028,.082,'Z','grey',26,.002); cyl(.0175,.010,x,-.028,.215,'Z','steel',26,.002); tube([(x,-.028,.22),(q*.022,-.030,L-.012)],.0068,'metal',12); tube([(x*.35,-.040,.07),(x*.35,-.047,.16),(x*.5,-.030,.27)],.0042,'rubber',8,.03)
        box(.026,.005,.040,0,-.0440,.135,'grey',.002); label(S,.25,.115,.026,.013,RECT['n1'],.0045,2)
        with at((0,0,0)): loft([(L-.062,.0270,.0300,.001),(L-.020,.0290,.0320,.0)],'seat',28,2.2)
    with bone('Foot_'+s):
        cyl(.0290,.066,A.x,A.y,A.z,'X','dark',30,.004)
        for q in(-1,1): cyl(.0155,.006,A.x+q*.0345,A.y,A.z,'X','steel',24,.0015)
        d=Vector((O.x-A.x,O.y-A.y,0)).normalized(); rz=math.atan2(d.y,d.x)+math.pi/2; n=Vector((O.x-A.x,O.y-A.y,0)).length
        with at((A.x,A.y,0),rz=rz): # -y is ahead
            prism([(-.030,.074),(.030,.074),(.040,.055),(.041,.0),(.046,-n+.003),(-.046,-n+.003),(-.041,.0),(-.040,.055)],-.018,.003,'rubber',.005)
            # a plain closed shoe, highest at the ankle
            def up(u,v):
                y=.070+(-n+.004-.070)*v; w=float(np.interp(v,[0,.12,.45,1],[.026,.037,.039,.0445])); h=float(np.interp(v,[0,.12,.38,.62,1],[.030,.052,.060,.050,.036])); t=math.pi*u; e=.62; return Vector((w*math.copysign(abs(math.cos(t))**e,math.cos(t)),y,.002+h*math.sin(t)**e))
            P=[[up(i/24,j/20) for i in range(25)] for j in range(21)]; mk([[Vector((0,P[0][0].y,.012))]*25]+P+[[Vector((0,P[-1][0].y,.012))]*25],'dark',False,smooth=55,c=Vector((0,-.04,.01)))
            for q in(-1,1): box(.006,.050,.010,q*.0385,-.03,.018,'grey',.002)
            loft([(.050,.031,.036,.002),(.066,.029,.033,.0)],'seat',28,2.4)
    with bone('Toe_'+s):
        with at((O.x,O.y,0),rz=rz):
            prism([(-.046,.0),(.046,.0),(.0455,-.045),(.034,-.078),(.012,-.088),(-.012,-.088),(-.034,-.078),(-.0455,-.045)],-.018,.003,'rubber',.005)
            def cap(u,v):
                t=math.pi*u; y=-.002-.084*math.sin(v*math.pi/2); c_=max(1e-3,math.cos(v*math.pi/2)); e=.62; return Vector(((.0445*c_**.5)*math.copysign(abs(math.cos(t))**e,math.cos(t)),y,.002+.0345*c_**.55*math.sin(t)**e))
            mk([[Vector((0,-.002,.010))]*25]+[[cap(i/24,j/14) for i in range(25)] for j in range(15)],'dark',False,smooth=55,c=Vector((0,-.03,.005)))
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True); PARTS.clear(); GROUP[:]=['Hips']; head(); neck(); torso(); waist()
    for s in'LR': arm(s); leg(s)
def export(out,tag='bot',weigh=None,extra=None,rest=None):
    """write PARTS as skinned meshes, one per material; group 'cloth' takes its weights from weigh(points); a part's 'set' names its mesh; rest: other places for the bones"""
    bones=list(CH.BONES)+['cloth']; sets=sorted({o.get('set',tag) for o in PARTS}); bpy.context.view_layer.update()
    for o in PARTS: a=o.data.attributes.new('g','INT','FACE'); a.data.foreach_set('value',[bones.index(o['grp'])+100*sets.index(o.get('set',tag))]*len(o.data.polygons))
    o=finish(tag,list(PARTS)); me=o.data
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=160; s.world=bpy.data.worlds.new('w'); s.world.light_settings.distance=.25
    ca=me.color_attributes.new('ao','FLOAT_COLOR','CORNER'); me.color_attributes.active_color=ca; s.render.bake.target='VERTEX_COLORS'; bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.bake(type='AO')
    ao=np.empty(len(me.loops)*4,np.float32); me.color_attributes['ao'].data.foreach_get('color',ao); ao=ao.reshape(-1,4)[:,0]
    me.calc_loop_triangles(); n=len(me.loop_triangles); L=np.empty(n*3,int); me.loop_triangles.foreach_get('loops',L); PI=np.empty(n,int); me.loop_triangles.foreach_get('polygon_index',PI)
    vi=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',vi); co=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3); nn=np.empty(len(me.loops)*3); me.corner_normals.foreach_get('vector',nn); nn=nn.reshape(-1,3); uv=np.empty(len(me.loops)*2); me.uv_layers['UVMap'].data.foreach_get('uv',uv); uv=uv.reshape(-1,2)
    # average the light over each vertex of a face group, against noise
    g=np.empty(len(me.polygons),int); me.attributes['g'].data.foreach_get('value',g); mi=np.empty(len(me.polygons),int); me.polygons.foreach_get('material_index',mi)
    sm=np.zeros(len(co)); ct=np.zeros(len(co)); np.add.at(sm,vi,ao); np.add.at(ct,vi,1); av=sm/np.maximum(ct,1); E=np.empty(len(me.edges)*2,int); me.edges.foreach_get('vertices',E); E=E.reshape(-1,2)
    for _ in range(3): s_=av*2; c_=np.full(len(av),2.); np.add.at(s_,E[:,0],av[E[:,1]]); np.add.at(s_,E[:,1],av[E[:,0]]); np.add.at(c_,E[:,0],1); np.add.at(c_,E[:,1],1); av=s_/c_
    ao=np.clip(.35+.75*av,0,1)[vi]
    G=glb.GLB(); sid,root=G.skin(CH.BONES,CH.PAR,CH.gl(CH.heads(p) if rest is None else rest)); G.j['scenes'][0]['nodes'].append(root); tot=0
    if extra: extra(G,sid)
    for q,st in enumerate(sets):
        for k,m in enumerate(me.materials):
            t=(mi[PI]==k)&(g[PI]//100==q)
            if not t.any(): continue
            l=L.reshape(-1,3)[t].ravel(); bb=np.repeat(g[PI][t]%100,3); v=np.concatenate([co[vi[l]],nn[l],uv[l],ao[l][:,None],bb[:,None]],1); _,f,inv=np.unique(np.round(v[:,[0,1,2,3,4,5,6,7,9]],4),axis=0,return_index=True,return_inverse=True); v=v[f]; tot+=len(v)
            U=v[:,6:8].copy()
            if m.name in('decal','face'): U[:,1]=1-U[:,1]
            j=np.zeros((len(v),4),int); j[:,0]=v[:,9]; w=np.zeros((len(v),4)); w[:,0]=1; c=np.repeat(v[:,8:9],4,1); c[:,3]=1; soft=v[:,9]==len(bones)-1
            if soft.any(): j[soft],w[soft]=weigh(v[soft][:,:3])
            G.j['scenes'][0]['nodes'].append(G.node(name=st+'_'+m.name,mesh=G.mesh(st+'_'+m.name,CH.gl(v[:,:3]),CH.gl(v[:,3:6]),U,inv.reshape(-1,3),G.material(m.name,pbrMetallicRoughness={'baseColorFactor':[1,1,1,1]}),j,w,col=c),skin=sid))
    import os; print(tag,G.save(out),tot,n,os.path.getsize(out))
if __name__=='__main__': build(); export('/home/user/orbital-pioneers/public/hero/robot.glb.gz',weigh=soft,rest=np.array([RH[b] for b in CH.BONES]))
