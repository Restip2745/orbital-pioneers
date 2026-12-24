"""The ark's maintenance robot: hard shells over actuators, on the crew's own skeleton (1.80 m, a man's limb lengths)."""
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
PX=.166/350
def head():
    """the face of the crew's robot portraits: oval shell, black screen from brow to chin, brow and chin plates"""
    c=H['Head']+Vector((0,-.020,.082)); k=lambda pts: mirror([(x*PX,z*PX) for x,z in pts])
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
        loft_([(-.150,.040,.044,.026),(-.105,.056,.062,.018)],'dark',c)
    n=H['Neck']; d=H['Head']+Vector((0,-.004,.0))
    with bone('Neck'), fr(n,d,Vector((1,0,0))):
        L=(d-n).length; loft([(-.02,.029,.030,0),(L+.02,.027,.028,0)],'dark',28,2)
        for i in range(5): z=.002+i*.021; loft([(z,.036-.001*i,.037,0),(z+.007,.0385-.001*i,.040,0),(z+.0155,.034-.001*i,.036,0)],'grey' if i%2==0 else 'steel',28,3)
        for i in range(4): box(.022,.008,.012,0,-.040,.009+i*.021,'dark',.003)
        for s in(-1,1):
            # two rams and a loom of cables each side, as in the portraits
            tube([(s*.062,-.028,-.028),(s*.043,-.024,L+.012)],.0052,'metal',12); tube([(s*.062,-.028,-.028),(s*.0515,-.0258,L*.55)],.0088,'grey',14); ball((s*.062,-.028,-.030),.011,.011,.011,'steel',12)
            tube([(s*.060,.026,-.02),(s*.044,.026,L+.012)],.0052,'metal',12); tube([(s*.060,.026,-.02),(s*.052,.026,L*.45)],.0085,'grey',14)
            for y,r,o in((-.006,.0042,.0),(.006,.0036,.006),(-.016,.003,.010)): tube([(s*(.050+o),y,-.03),(s*(.060+o),y+.004,L*.35),(s*(.046+o*.4),y+.006,L+.016)],r,'rubber',8,.05)
            for q in(.2,.5,.8): cyl(.0135,.004,s*(.056-.004*q),0,L*q,'Z','dark',12,.001)
def loft_(secs,m,c): 
    with at((c.x,c.y,c.z)): loft(secs,m,30,2.4)
def torso():
    c=H['Chest']; z0=c.z; y=c.y-.004; C0=(0,0,.17)
    core=[(.0,.112,.078,0),(.07,.136,.094,0),(.17,.150,.100,0),(.26,.138,.090,.004),(.300,.100,.072,.012)]
    P=[(.0,.112,.090,0),(.03,.126,.101,0),(.10,.151,.116,0),(.17,.164,.123,0),(.235,.158,.117,.001),(.275,.142,.104,.005),(.31,.118,.086,.010)]
    S=Chest(P,3.3); fa=lambda x:(lambda v:S.a(x(v) if callable(x) else x,v))
    with bone('Chest'),at((0,y,z0)):
        loft(core,'dark',44,3)
        for s in(-1,1):
            o=lambda a,b:((lambda v:S.a(a(v),v)),(lambda v:S.a(b(v),v))) if s>0 else ((lambda v:S.a(-b(v),v)),(lambda v:S.a(-a(v),v)))
            # breastplate: chamfered at the arm and at the waist
            plate(S,C0,*o(pw((0,.0022),(.3,.0022)),pw((.018,.060),(.07,.118),(.115,.140),(.17,.1545),(.225,.150),(.262,.118))),(.022,.262),.009,'white',14,18,.005)
            # flank below the arm
            plate(S,C0,*((lambda v:S.a(pw((.03,.075),(.075,.126),(.12,.148),(.16,.160))(v),v)+.004,lambda v:1.03) if s>0 else (lambda v:.47,lambda v:S.a(-pw((.03,.075),(.075,.126),(.12,.148),(.16,.160))(v),v)-.004)),(.03,.15),.006,'white',10,10,.004)
            # collar yoke: a band along the top that drops to a notch in the middle
            top=pw((0,.0),(.3,.0)); 
            plate(S,C0,*o(pw((.236,.0),(.262,.028),(.30,.050)),pw((.236,.030),(.2585,.062),(.268,.120),(.30,.112))),(.236,.298),.0145,'white',12,10,.004)
            bolt(s*.034,-.1335+.004,.262,'Y',.0045); bolt(s*.112,S(S.a(.112,.235),.235).y-.010,.235,'Y',.0045)
            box(.045,.004,.004,s*.07,S(S.a(.07,.055),.055).y-.0095,.055,'dark',.001,rot=(0,-s*.45,0))
            # pad over the root of the neck, with its hinge and clip
            def pad(a,v,s=s):
                t=(v-.5)*math.radians(196); w=a-.5; rr=.092; z=.262+.076*math.cos(t)*(1-.34*(a if s>0 else 1-a)); return Vector((s*.106+w*.082,-.004+(.112-.010*(a if s>0 else 1-a))*math.sin(t),z))
            pc=(s*.106,0,.2); plate(pad,pc,lambda v:0,lambda v:1,(.0,1.),.0075,'white',10,22,.005); plate(pad,pc,lambda v:.03,lambda v:.97,(.03,.97),-.004,'dark',8,18,.004,0)
            box(.030,.010,.017,s*.110,-.1262,.2525,'dark',.003); box(.020,.012,.030,s*.110,-.1245,.236,'grey',.003); box(.014,.013,.010,s*.110,-.1262,.228,'dark',.002); bolt(s*.110,-.1312,.244,'Y',.003)
            # joint collar at the shoulder
            cyl(.054,.030,s*.150,.004,.232,'X','grey',32,.006); box(.012,.040,.034,s*.163,-.045,.200,'dark',.004); box(.008,.026,.020,s*.168,-.055,.200,'steel',.002)
        box(.05,.016,.012,0,-.118,.252,'dark',.004)
        # pack
        box(.225,.070,.215,0,.135,.165,'white',.020,seg=3); box(.17,.016,.12,0,.172,.18,'dark',.006)
        for i in range(6): box(.15,.012,.0075,0,.182,.135+i*.018,'steel',.002)
        for s in(-1,1): tube([(s*.085,.165,.075),(s*.095,.175,.03),(s*.07,.10,-.015)],.0095,'rubber',10,.03); cyl(.013,.02,s*.095,.172,.255,'Y','orange',14)
        loft([(.285,.076,.062,.014),(.312,.058,.052,.016)],'grey',34,2.2)
    for b,r in(('Spine2',(.108,.080)),('Spine1',(.106,.079))):
        q=H[b]
        with bone(b),at((0,q.y-.004,q.z)):
            loft([(-.012,r[0]-.01,r[1]-.01,0),(.075,r[0]-.01,r[1]-.01,0)],'dark',30,2.6)
            for i in range(3): loft([(-.006+i*.023,r[0],r[1],0),(.010+i*.023,r[0],r[1],0)],'rubber',30,2.6)
            for s in(-1,1): tube([(s*.075,.078,-.01),(s*.075,.078,.07)],.009,'metal',10)
            A=Chest([(-.02,r[0],r[1]+.004,0),(.09,r[0],r[1]+.004,0)],3)
            for s in(-1,1): plate(A,(0,0,.03),*(((lambda v:A.a(.004,v)),(lambda v:A.a(.066-.25*(v-.03)*(b=='Spine1')*-1,v))) if s>0 else ((lambda v:A.a(-.066+.25*(v-.03)*(b=='Spine1')*-1,v)),(lambda v:A.a(-.004,v)))),(.0,.052),.006,'grey',8,7,.004)
    h=H['Hips']
    with bone('Hips'),at((0,h.y,h.z)):
        loft([(-.075,.066,.066,0),(-.03,.105,.084,0),(.03,.122,.09,0),(.062,.112,.084,0)],'dark',36,3)
        loft([(-.055,.089,.088,0),(-.01,.120,.098,0),(.045,.1255,.0965,0)],'white',20,3,arc=(.6,.9)); loft([(-.055,.089,.088,0),(-.01,.120,.098,0),(.045,.1255,.0965,0)],'white',20,3,arc=(.1,.4))
        box(.05,.02,.024,0,-.096,.03,'orange',.006); decal(0,.0985,.012,.08,.04,RECT['volt'],'+Y')
def arm(s):
    U,F,T,W=(H[k+'_'+s] for k in('UpperArm','Forearm','Twist','Hand')); hx=(F-U).cross(W-F).normalized(); k=1 if s=='L' else -1
    with bone('Clavicle_'+s):
        c=U+Vector((-k*.045,.004,.004)); cyl(.050,.05,c.x,c.y,c.z,'X','steel',28,.006)
    with bone('UpperArm_'+s):
        ball(U+Vector((k*.004,0,.004)),.062,.063,.064,'dark',18)
        def pl(a,v,k=k):
            # over the top of the shoulder and down the outside, cut square at the bottom
            t=v*math.radians(148)-math.radians(28); q=(a-.5)*2; w=.074*(1-.10*max(0,v-.55)); r=.080+.006*math.sin(v*3); zz=.004+r*math.cos(t) if t<math.pi/2 else .004-(t-math.pi/2)*r*1.0; xx=r*math.sin(min(t,math.pi/2))+.004*(v>.6)*0
            f=abs(q)**3.2; return U+Vector((k*(xx-.012-f*.020*math.sin(min(max(t,0),math.pi/2))),q*w,zz-f*.020*math.cos(min(t,math.pi/2))))
        pc=U+Vector((-k*.02,0,-.03)); plate(pl,pc,lambda v:0,lambda v:1,(0,1),.006,'white',16,20,.005); plate(pl,pc,lambda v:.02,lambda v:.98,(.02,.98),-.006,'dark',12,16,.004,0)
        plate(pl,pc,lambda v:.5-.33*math.sqrt(max(0,1-((v-.55)/.24)**2)),lambda v:.5+.33*math.sqrt(max(0,1-((v-.55)/.24)**2)),(.315,.785),.0085,'white',12,14,.004)
        for q in(-1,1): bolt(U.x+k*.030,U.y+q*.0795,U.z-.012,'Y',.006); cyl(.021,.010,U.x+k*.004,U.y+q*.064,U.z-.006,'Y','grey',26,.002); cyl(.010,.013,U.x+k*.004,U.y+q*.065,U.z-.006,'Y','dark',18,.001)
        with fr(U,F,hx):
            L=(F-U).length; loft([(.03,.046,.048,0),(.10,.043,.046,0),(L-.03,.034,.038,0)],'dark',26,2.4)
            loft([(.062,.0525,.0555,0),(.12,.052,.0545,0),(L-.052,.0425,.0465,0)],'white',28,2.6); loft([(.118,.0535,.056,0),(.130,.053,.0555,0)],'orange',28,2.6)
            cyl(.042,.082,0,0,L,'X','steel',28,.004); 
            for q in(-1,1): cyl(.034,.012,q*.045,0,L,'X','grey',26,.003); cyl(.012,.006,q*.053,0,L,'X','dark',16,.001)
            tube([(0,.046,.12),(0,.056,L-.07),(0,.05,L-.02)],.006,'rubber',8,.04)
    L=(W-F).length
    with bone('Forearm_'+s),fr(F,W,hx):
        loft([(.0,.030,.034,0),(.05,.036,.038,0),(L*.52,.034,.036,0)],'dark',26,2.4); loft([(.036,.0465,.0490,0),(.08,.0485,.0500,0),(L*.50,.0435,.0455,0)],'white',30,2.7)
        box(.03,.012,.055,0,.0500,.085,'dark',.004); box(.02,.004,.036,0,.0565,.085,'screen0' if 0 else 'cold',.001)
    with bone('Twist_'+s),fr(F,W,hx):
        loft([(L*.515,.0425,.0445,0),(L*.75,.0375,.039,0),(L-.045,.0315,.0325,0)],'grey',30,2.7); loft([(L-.045,.026,.027,0),(L-.012,.026,.027,0)],'rubber',24,2)
        for q in(-1,1): tube([(q*.030,.012,L*.6),(q*.027,.012,L-.006)],.0045,'metal',8)
    M=H['F31_'+s]; ac=(H['F51_'+s]-H['F21_'+s]).normalized()
    with bone('Hand_'+s),fr(W,M,ac):
        l=(M-W).length; cyl(.024,.05,0,0,-.002,'X','steel',22,.003); loft([(.008,.027,.0165,0),(.035,.039,.0185,0),(l-.012,.043,.0165,0)],'dark',26,3.4)
        for q in(-1,1): loft([(.022,.0335,.0045,q*.0185),(l-.020,.0375,.0045,q*.0175)],'white' if q*k*-1>0 else 'grey',20,3.4) 
    for f in range(1,6):
        P=[H[f'F{f}{j}_{s}'] for j in(1,2,3)]; P.append(P[2]+(P[2]-P[1]).normalized()*.024); r=.0105 if f>1 else .012; r*=.9 if f==5 else 1
        for j in range(3):
            with bone(f'F{f}{j+1}_{s}'),fr(P[j],P[j+1],ac if f>1 else hx):
                l=(P[j+1]-P[j]).length; cyl(r*.92,r*2.05,0,0,0,'X','steel',16,.0012); loft([(r*.55,r*.86,r*.86,0),(l*.55,r*.92,r*.9,0),(l-(r*.6 if j<2 else 0),r*.8,r*.78,0)],'dark' if j<2 else 'rubber',16,3)
                if j<2 and l>.02: loft([(r*.9,r*1.0,r*.45,(1 if s=='L' else 1)*0),(l-r*1.05,r*.95,r*.42,0)],'grey',14,3)
def leg(s):
    T,K,A,O=(H[k+'_'+s] for k in('Thigh','Shin','Foot','Toe')); k=1 if s=='L' else -1; X=Vector((1,0,0))
    with bone('Hips'): cyl(.056,.05,T.x-k*.028,T.y,T.z,'X','steel',30,.006)
    with bone('Thigh_'+s):
        cyl(.060,.05,T.x+k*.022,T.y,T.z,'X','dark',30,.006); cyl(.049,.014,T.x+k*.052,T.y,T.z,'X','grey',30,.004); cyl(.017,.006,T.x+k*.061,T.y,T.z,'X','steel',16,.001)
        with fr(T,K,X):
            L=(K-T).length; loft([(.0,.052,.058,0),(.12,.058,.064,0),(L-.05,.041,.046,0)],'dark',30,2.6)
            loft([(.055,.0665,.076,.004,0),(.14,.0685,.0765,.004),(.26,.0605,.0665,.002),(L-.075,.0515,.056,0)],'white',16,2.8,arc=(.53,.97)); loft([(.075,.066,.075,.002),(.14,.068,.0755,.002),(.26,.060,.066,.001),(L-.085,.051,.0555,0)],'grey',16,2.8,arc=(.02,.48))
            loft([(.205,.0665,.0735,.003),(.219,.0655,.0725,.003)],'orange',30,2.8,arc=(.53,.97))
            cyl(.052,.088,0,0,L,'X','steel',30,.005)
            for q in(-1,1): cyl(.043,.014,q*.050,0,L,'X','grey',30,.003); cyl(.014,.006,q*.059,0,L,'X','dark',16,.001)
            tube([(k*.066,-.02,.10),(k*.07,-.025,.25),(k*.058,-.03,L-.05)],.0065,'rubber',8,.05)
    with bone('Shin_'+s),fr(K,A,X):
        L=(A-K).length; loft([(.015,.036,.040,0),(.12,.040,.046,-.008),(L-.05,.029,.033,0)],'dark',28,2.6)
        ball(Vector((0,.012,.0)),.041,.052,.052,'white',14,1,(0,1),(.30,.70)) 
        loft([(.05,.0500,.054,.004),(.13,.0520,.0555,.002),(.27,.0435,.0465,.002),(L-.07,.0365,.0395,.002)],'white',18,2.8,arc=(.48,1.02)); loft([(.075,.0480,.058,-.008),(.15,.0490,.060,-.010),(.25,.0420,.049,-.004),(L-.12,.0365,.0405,0)],'grey',16,2.6,arc=(.05,.45))
        for q in(-1,1): tube([(q*.030,-.036,L*.55),(q*.026,-.044,L-.005)],.006,'metal',10); tube([(q*.031,-.034,L*.5),(q*.028,-.040,L*.78)],.0095,'grey',10)
        decal(0,0,0,.0,.0,RECT['n4'],'-Y') if 0 else None
    fl=0
    with bone('Foot_'+s):
        cyl(.034,.078,A.x,A.y,A.z,'X','steel',26,.004)
        d=Vector((O.x-A.x,O.y-A.y,0)).normalized(); rz=math.atan2(d.y,d.x)+math.pi/2; n=Vector((O.x-A.x,O.y-A.y,0)).length
        with at((A.x,A.y,0),rz=rz): # -y is ahead
            prism([(-.036,.075),(.036,.075),(.042,.03),(.046,-n+.004),(-.046,-n+.004),(-.042,.03)],-.018,.004,'rubber',.006); prism([(-.034,.072),(.034,.072),(.040,.03),(.044,-n+.006),(-.044,-n+.006),(-.040,.03)],.003,.030,'dark',.008)
            bm=[(.030,.034,.045,.024),(.050,.034,.042,.012),(.074,.030,.034,.0)]; loft([(z,w,dd,oy) for z,w,dd,oy in bm],'grey',28,3)
            box(.074,n-.05,.036,0,-(n-.05)/2-.03,.040,'white',.012,seg=3,taper=(.72,.86)); box(.06,.03,.045,0,.055,.045,'white',.012,seg=3)
    with bone('Toe_'+s):
        with at((O.x,O.y,0),rz=rz):
            prism([(-.046,.0),(.046,.0),(.045,-.05),(.030,-.085),(-.030,-.085),(-.045,-.05)],-.018,.004,'rubber',.006); prism([(-.044,-.002),(.044,-.002),(.043,-.05),(.028,-.082),(-.028,-.082),(-.043,-.05)],.003,.034,'white',.010,seg=3)
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True); PARTS.clear(); GROUP[:]=['Hips']; head(); torso()
    for s in'LR': arm(s); leg(s)
def export(out,tag='bot',weigh=None,extra=None,block=None):
    """write PARTS as skinned meshes, one per material; group 'cloth' takes its weights from weigh(points); a part's 'set' names its mesh"""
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
    G=glb.GLB(); sid,root=G.skin(CH.BONES,CH.PAR,CH.gl(CH.heads(p))); G.j['scenes'][0]['nodes'].append(root); tot=0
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
if __name__=='__main__': build(); export('/home/user/orbital-pioneers/public/hero/robot.glb.gz')
