"""The stasis deck of the opening: one 2.4 m bay, at the size of real people. x across, y along, z up."""
import sys; sys.path[:0]=['/tmp/work/room']
from kit3 import *
import kit3
from decals import RECT
W,L,H,HX=2.1,2.4,2.62,1.32   # hull half width, bay length, ceiling height, half width of the flat ceiling
def rr(w,h,r,n=5,cx=0,cy=0):
    """rounded rectangle outline"""
    o=[]
    for k,(sx,sy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        for i in range(n+1): a=math.pi/2*(k+i/n); o.append((cx+sx*(w/2-r)+r*math.cos(a),cy+sy*(h/2-r)+r*math.sin(a)))
    return o
def frame(w,h,border,r,y0,y1,zc,m,b=.006,bow=0):
    """a rounded frame in the xz plane between depths y0 and y1"""
    bm=bmesh.new(); O,I=rr(w,h,r),rr(w-2*border,h-2*border,max(r-border*.5,.01)); R=[[bm.verts.new((p[0],y,zc+p[1])) for p in q] for q,y in((O,y0),(I,y0),(I,y1),(O,y1))]; n=len(O)
    for a in range(4):
        for i in range(n): bm.faces.new((R[a][i],R[a][(i+1)%n],R[(a+1)%4][(i+1)%n],R[(a+1)%4][i]))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); return add(bm,m,b,2,50)
class grp:
    def __init__(s,g): s.g=g
    def __enter__(s): GROUP.append(s.g)
    def __exit__(s,*a): GROUP.pop()
def pod_body(num):
    """local: width x, back at y=.41, front at y=-.41"""
    box(.98,.80,.13,0,.0,.065,'dark',.01); box(.9,.05,.05,0,-.405,.07,'strip',.004)
    box(.98,.82,.05,0,0,.155,'grey',.012)
    # shell: a deep C, open to the front
    w,d,t=.49,.41,.085; c=.13
    out=[(-w,-d+.05),(-w+.03,-d)]+[(-w+t+.012,-d),(-w+t+.03,-d+.05)]
    inner=[(-w+t+.03,d-t-.16),(-w+t+.16,d-t-.03),(w-t-.16,d-t-.03),(w-t-.03,d-t-.16)]
    poly=out+inner+[(w-t-.03,-d+.05),(w-t-.012,-d),(w-.03,-d),(w,-d+.05),(w,d-c),(w-c,d),(-w+c,d),(-w,d-c)]
    prism(poly,.18,1.93,'white',.007)
    # shadow line and trim halfway, side panel seams
    for s in(-1,1):
        box(.006,.60,.012,s*.4905,.0,.62,'dark',0); box(.006,.60,.012,s*.4905,.0,1.5,'dark',0)
        box(.03,.05,1.66,s*.452,-.418,1.05,'dark',.006)
        with grp('small'):
            for z in(.28,.8,1.3,1.82): bolt(s*.452,-.446,z,'Y',.006)
    # quilted liner round the sleeper
    hw,back,fr=.372,.262,-.30; r=.15; per=[]
    seg=[(-hw,fr),(-hw,back-r)]; a=[(-hw+r-r*math.cos(t),back-r+r*math.sin(t)) for t in [math.pi/2*i/6 for i in range(1,7)]]; line=seg+a+[(-x,y) for x,y in reversed(a)]+[(hw,back-r),(hw,fr)]
    P=[Vector((*q,0)) for q in line]; ln=[0]
    for q,s in zip(P,P[1:]): ln.append(ln[-1]+(s-q).length)
    def at_(u):
        u=min(max(u,0),1)*ln[-1]; i=max(j for j in range(len(ln)-1) if ln[j]<=u+1e-9); k=(u-ln[i])/(ln[i+1]-ln[i]); return P[i].lerp(P[i+1],k),(P[i+1]-P[i]).normalized()
    cells,rows=9,11
    def quilt(u,v):
        p,t=at_(u); n=Vector((t.y,-t.x,0)); bu=abs(math.sin(math.pi*u*cells))**.45*abs(math.sin(math.pi*v*rows))**.45; q=p+n*(.004+.026*bu); return (q.x,q.y,.19+v*1.70)
    sheet(quilt,cells*4,rows*4,'pad')
    # head rest, shoulder and hip supports, foot plate
    box(.27,.07,.2,0,.205,1.66,'dark',.03,seg=3); box(.23,.05,.16,0,.175,1.66,'pad',.024,seg=3)
    for s in(-1,1):
        box(.07,.15,.13,s*.31,.12,1.37,'dark',.028,seg=3); box(.06,.13,.17,s*.315,.12,.98,'dark',.026,seg=3)
        box(.022,.03,1.56,s*.383,-.335,1.05,'cold',.004); box(.034,.012,1.6,s*.383,-.318,1.05,'metal',.003)
    box(.6,.42,.03,0,-.05,.2,'dark',.008)
    with grp('small'):
        for i in range(7): box(.56,.014,.012,0,-.22+i*.055,.221,'steel',0)
        # leads from the liner to the sleeper's collar
        tube([(-.30,.17,1.52),(-.2,.10,1.56),(-.12,.13,1.47)],.007,'orange',6); tube([(.30,.17,1.50),(.22,.08,1.53),(.12,.13,1.46)],.007,'blue',6)
    # crown
    prism([(-.49,-.33),(-.41,-.41),(.41,-.41),(.49,-.33),(.49,.28),(.36,.41),(-.36,.41),(-.49,.28)],1.93,2.12,'white',.014); box(.9,.72,.03,0,0,1.925,'dark',.004); box(.5,.2,.02,0,-.12,1.905,'cold',.004)
    box(.25,.02,.125,-.19,-.412,2.025,'dark',.006); decal(-.19,-.4225,2.025,.215,.1,RECT['vitals'],'-Y','screen'); decal(.13,-.4105,2.03,.15,.075,RECT[f'n{num}'],'-Y')
    box(.11,.016,.03,.33,-.412,2.03,'dark',.004); box(.092,.012,.016,.33,-.418,2.03,'status',.002)
    with grp('small'):
        for i in range(8): box(.3,.012,.006,.18,-.06+i*.035-.05,2.1215,'dark',0)
        for x in(-.44,.44):
            for z in(1.965,2.085): bolt(x,-.385,z,'Y',.006)
    tube([(-.3,.15,2.1),(-.3,.15,2.2),(-.3,.33,2.36)],.028,'rubber',10,.08); tube([(-.2,.18,2.1),(-.2,.18,2.18),(-.2,.36,2.34)],.018,'metal',8,.06); tube([(.3,.1,2.1),(.3,.1,2.22),(.3,.33,2.38)],.036,'grey',10,.09)
    for x,y,r_ in((-.3,.15,.042),(-.2,.18,.028),(.3,.1,.05)): cyl(r_,.03,x,y,2.13,'Z','steel',14)
    # seal round the opening
    frame(.86,1.72,.045,.07,-.424,-.408,1.055,'rubber',.004)
    # hinges and latch keeper
    for z in(.42,1.05,1.68): cyl(.02,.11,-.475,-.44,z,'Z','steel',12); 
    box(.03,.03,.16,.468,-.425,1.05,'steel',.005)
    decal(.0,-.4285,.105,.0,.0,RECT['hazard'],'-Y') if 0 else None
    decal(0,-.4015,.125,.42,.03,RECT['hazard'],'-Y')
def pod_door():
    """closed position, in the pod's frame; hinge line at x=-.475, y=-.44"""
    frame(.90,1.76,.075,.085,-.475,-.428,1.055,'white',.009); frame(.765,1.625,.018,.06,-.481,-.44,1.055,'dark',.004)
    with grp(GROUP[-1]):
        box(.028,.03,.34,.413,-.507,1.05,'blue',.012,seg=3); 
        for z in(.90,1.20): box(.024,.03,.03,.413,-.488,z,'steel',.004)
        for z in(.42,1.05,1.68): box(.09,.012,.075,-.425,-.480,z,'steel',.004)
        decal(.0,-.4752,.212,.17,.042,RECT['stasis'],'-Y')
def pod_glass():
    sheet(lambda u,v:((u-.5)*.735,-.462-.028*(1-(2*u-1)**2),.245+v*1.62),14,2,'glass')
def hull():
    prof=[(W,.0),(W,2.08),(HX+.1,H),(-HX-.1,H),(-W,2.08),(-W,0)]
    # skin behind everything
    for s in(-1,1):
        box(.04,L,2.1,s*(W+.02),0,1.05,'grey',0)
    def slant(s,m,th,y0,y1,a=0,b=1,off=0,bv=.006):
        p,q=Vector((W,2.08)),Vector((HX+.08,H)); d=q-p; n=Vector((d.y,-d.x)).normalized()*-1
        if n.x>0: n=-n
        A,B=p+d*a+n*off,p+d*b+n*off; poly=[(s*v.x,v.y) for v in(A,B,B-n*th,A-n*th)]; prism(poly,y0,y1,m,bv,'Y')
    for s in(-1,1):
        slant(s,'grey',.04,-L/2,L/2,0,1,0,0)
        for y0,y1 in((-1.09,-.02),(.02,1.09)):
            slant(s,'white',.03,y0,y1,.05,.40,.03); slant(s,'dark',.02,y0+.03,y1-.03,.46,.80,.022)
            slant(s,'lamp',.01,y0+.07,y1-.07,.52,.74,.034,.003)
            slant(s,'white',.03,y0,y1,.84,1.0,.03)
    # ribs: pressure frames at both ends (halved by the repeat)
    out=[(s*x,z) for s,x,z in((1,W+.03,0),(1,W+.03,2.1),(1,HX+.12,H+.03),(-1,HX+.12,H+.03),(-1,W+.03,2.1),(-1,W+.03,0))]
    inn=[(-W+.36,0),(-W+.36,1.98),(-HX+.12,H-.13),(HX-.12,H-.13),(W-.36,1.98),(W-.36,0)]
    prism(out+inn,L/2-.05,L/2+.05,'white',.008,'Y')
    inn2=[(-W+.33,0),(-W+.33,1.995),(-HX+.105,H-.10),(HX-.105,H-.10),(W-.33,1.995),(W-.33,0)]
    inn3=[(-W+.385,0),(-W+.385,1.965),(-HX+.135,H-.155),(HX-.135,H-.155),(W-.385,1.965),(W-.385,0)]
    prism(inn2+inn3[::-1],L/2-.085,L/2+.085,'grey',.005,'Y')
    with grp('small'):
        for s in(-1,1):
            for z in(.25,.6,.95,1.3,1.65,1.9): bolt(s*(W-.386),L/2-.06,z,'X'); bolt(s*(W-.386),L/2+.06,z,'X')
        for x in(-.9,-.45,0,.45,.9): bolt(x,L/2-.06,H-.157,'Z'); bolt(x,L/2+.06,H-.157,'Z')
    for s in(-1,1): decal(s*(W-.388),L/2,1.52,.095,.05,RECT['frame'],'-X' if s>0 else '+X')
    # ceiling
    box(2*HX+.2,L,.04,0,0,H+.02,'grey',0)
    for s in(-1,1):
        for y in(-.55,.55):
            box(.30,1.02,.045,s*.62,y,H-.03,'white',.008); box(.21,.94,.012,s*.62,y,H-.055,'lamp',.003)
            for yy in(-.18,.18): box(.215,.008,.016,s*.62,y+yy,H-.058,'grey',0)
        tube([(s*1.0,-L/2,H-.10),(s*1.0,L/2,H-.10)],.036,'metal' if s>0 else 'copper',14,cap=False); tube([(s*1.1,-L/2,H-.085),(s*1.1,L/2,H-.085)],.02,'steel',10,cap=False)
        tube([(s*.88,-L/2,H-.06),(s*.88,L/2,H-.06)],.014,'orange' if s<0 else 'blue',8,cap=False)
        for y in(-.6,.6):
            box(.30,.035,.012,s*1.0,y,H-.145,'steel',.003); 
            for x in(.86,1.14): box(.012,.035,.14,s*x,y,H-.075,'steel',.002)
        cyl(.05,.05,s*1.0,0.05,H-.10,'Y','steel',16)
    # cable tray down the middle
    box(.44,L,.012,0,0,H-.15,'steel',0)
    for s in(-1,1): box(.012,L,.075,s*.22,0,H-.118,'steel',0)
    rnd=random.Random(5)
    for i in range(11):
        x=-.185+i*.037; r_=rnd.choice((.012,.015,.018)); m=rnd.choice(('rubber','rubber','dark','grey','orange','blue')); j=[rnd.uniform(-.006,.006) for _ in range(5)]
        tube([(x,-L/2,H-.125),(x+j[0],-.6,H-.122),(x+j[1],0,H-.125),(x+j[2],.6,H-.121),(x,L/2,H-.125)],r_,m,7,.2,cap=False)
    with grp('small'):
        for y in(-1.0,-.6,-.2,.2,.6,1.0): box(.42,.03,.008,0,y,H-.1535,'grey',0); box(.40,.018,.045,0,y+.1,H-.118,'dark',.004)
    cyl(.055,.04,.36,-.0,H-.02,'Z','white',20); cyl(.03,.02,.36,0,H-.045,'Z','dark',16)
    tube([(-.36,0,H),(-.36,0,H-.07)],.012,'metal',8); cyl(.024,.012,-.36,0,H-.075,'Z','copper',12)
    # floor
    box(2*W,L,.05,0,0,-.065,'dark',0)
    for y in(-.9,-.3,.3,.9):
        for x in(-.4,.4):
            box(.788,.588,.04,x,y,-.02,'floor',.006)
            with grp('small'):
                for bx in(-.36,.36):
                    for by in(-.26,.26): cyl(.011,.004,x+bx,y+by,.0015,'Z','steel',8,0)
    for s in(-1,1):
        box(.05,L,.03,s*.835,0,-.015,'steel',0); box(.05,L,.03,s*1.165,0,-.015,'steel',0)
        for i in range(48): box(.29,.012,.024,s*1.0,-L/2+.025+i*.05,-.013,'steel',0)
        box(.022,L-.12,.006,s*.835,0,.002,'strip',0)
        tube([(s*.96,-L/2,-.036),(s*.96,L/2,-.036)],.018,'copper',6,cap=False)
        box(.12,L,.02,s*1.25,0,-.01,'dark',0)
    decal(.4,.3,.0012,.30,.15,RECT['deck'],'+Z')
def gap(s):
    """the service column between a pair of pods, and the wall beside the frames"""
    X=lambda d:s*(W-d); f='-X' if s>0 else '+X'
    box(.05,.2,1.98,X(.12),0,1.0,'dark',.004)
    for y,r_,m in((-.065,.024,'metal'),(-.01,.016,'copper'),(.035,.016,'steel'),(.075,.02,'rubber')): tube([(X(.2),y,.1),(X(.2),y,2.05),(X(.42),y*1.2,2.27)],r_,m,10,.08)
    for z in(.35,1.25,1.8): box(.05,.205,.03,X(.2),0,z,'steel',.004)
    box(.12,.19,.44,X(.3),0,.80,'white',.012); box(.012,.15,.12,X(.365),0,.92,'dark',.004); decal(X(.372),0,.92,.135,.10,RECT['eng'],f,'screen')
    decal(X(.361),0,.665,.15,.075,RECT['volt'],f)
    with grp('small'):
        for i in range(3): cyl(.013,.03,X(.375),-.05+i*.05,.77,'X',('orange','grey','blue')[i],12)
        for y in(-.08,.08):
            for z in(.6,1.0): bolt(X(.362),y,z,'X',.006)
    # a hand wheel valve higher up
    cyl(.03,.10,X(.26),-.065,1.45,'X','steel',14); cyl(.055,.014,X(.33),-.065,1.45,'X','orange',20,.004); cyl(.016,.03,X(.335),-.065,1.45,'X','steel',10)
    decal(X(.3),.0,1.62,.0,.0,RECT['h2o'],f) if 0 else None
    # upright grab rails by the frames
    for y in(-1.09,1.09): tube([(X(.40),y,.86),(X(.46),y,.86),(X(.46),y,1.36),(X(.40),y,1.36)],.0125,'blue',10,.03)
    for y in(-1.115,1.115): box(.3,.03,1.95,X(.16),y,1.0,'grey',.004)
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True); PARTS.clear(); hull()
    k=0
    for s in(-1,1):
        gap(s)
        for y in(-.61,.61):
            with at((s*(W-.42),y,0),rz=(math.pi/2 if s<0 else -math.pi/2)):
                pod_body(k)
                with grp(f'door{k}'): pod_door()
                with grp(f'glass{k}'): pod_glass()
            k+=1
kit3.MATS['status']=((.02,.02,.02),0,.4,0); kit3.MATS['glass']=((.7,.85,.95),0,.1,0)
if __name__=='__main__':
    build(); G={}
    for o in PARTS: G.setdefault(o['grp'],[]).append(o)
    tot=0
    for g,ps in G.items(): n=sum(len(o.data.vertices) for o in ps); t=sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in ps); tot+=t; print(g,len(ps),n,t)
    print('tris',tot)
