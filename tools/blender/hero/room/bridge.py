"""The bridge of the opening, at the size of real people. x across, y ahead (the window is at +y), z up."""
import sys; sys.path[:0]=['/tmp/work/room']
import kit3, room as RM
from room import *
import bake as BK
from bake import *
HWX,FY,BYY,TP=4.5,4.5,5.3,3.3     # half width, window plane, back wall, ceiling
kit3.MATS['scr']=((.9,.9,.9),0,.3,1); kit3.MATS['seat']=((.05,.054,.06),0,.75,0); kit3.MATS['lens']=((.9,.9,.9),0,.2,1)
def screen_quad(c,n,up,w,h,i):
    """screen number i of the bridge atlas (4 x 2)"""
    n=Vector(n).normalized(); up=Vector(up); up=(up-n*up.dot(n)).normalized(); rt=up.cross(n); c=Vector(c)+n*.002; bm=bmesh.new(); u=bm.loops.layers.uv.new('UVMap'); vs=[bm.verts.new(c+rt*a*w/2+up*b*h/2) for a,b in((-1,-1),(1,-1),(1,1),(-1,1))]; f=bm.faces.new(vs); x0,y0=(i%4)/4,(i//4)/2
    for l,q in zip(f.loops,((0,1),(1,1),(1,0),(0,0))): l[u].uv=(x0+q[0]/4,1-(y0+q[1]/2))
    o=add(bm,'scr'); o['fixeduv']=1
def ring(r0,r1,z0,z1,m,n=64,b=.004,a0=0,a1=1):
    bm=bmesh.new(); full=a1-a0>=.999; k=n if full else n+1; R=[[bm.verts.new((r*math.cos(2*math.pi*(a0+(a1-a0)*i/n)),r*math.sin(2*math.pi*(a0+(a1-a0)*i/n)),z)) for i in range(k)] for r,z in((r1,z0),(r1,z1),(r0,z1),(r0,z0))]
    for q in range(4):
        for i in range(k if full else k-1): bm.faces.new((R[q][i],R[q][(i+1)%k],R[(q+1)%4][(i+1)%k],R[(q+1)%4][i]))
    if not full: bm.faces.new([R[q][0] for q in range(4)][::-1]); bm.faces.new([R[q][-1] for q in range(4)])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); return add(bm,m,b,2,40)
def table():
    ring(.0,.62,.0,.05,'dark',48); prism([(.40*math.cos(i*math.pi/8),.40*math.sin(i*math.pi/8)) for i in range(16)],.05,.72,'dark',.01)
    for i in range(8):
        with at(rz=i*math.pi/4+.39): box(.05,.24,.62,.42,0,.40,'grey',.008); box(.012,.16,.40,.449,0,.42,'white',.004); 
    with grp('small'):
        for i in range(8):
            with at(rz=i*math.pi/4+.39):
                for z in(.26,.58): bolt(.458,.06,z); bolt(.458,-.06,z)
    ring(.60,.98,.72,.80,'grey',80,.012); ring(.74,1.02,.80,.92,'white',80,.018); ring(.735,.765,.905,.935,'metal',80,.004); ring(.0,.735,.86,.885,'dark',64,0); ring(.0,.70,.885,.889,'lens',64,0)
    ring(1.015,1.026,.845,.862,'cold',80,0)
    for i in range(12):
        with at(rz=i*math.pi/6+.13):
            box(.10,.30,.016,.875,0,.922,'dark',.004,rot=(0,.0,0)); 
            with grp('small'):
                if i%3==0: screen_quad((.875,0,.9305),(0,0,1),(-1,0,0),.27,.085,i%4)
                else:
                    for j in range(5): box(.022,.03,.01,.89,-.10+j*.05,.932,('grey','grey','orange','grey','blue')[(i+j)%5],.002)
                    cyl(.013,.016,.85,.08,.935,'Z','metal',14); cyl(.013,.016,.85,-.08,.935,'Z','metal',14)
    # hand rail round it
    ring(1.10,1.128,.93,.958,'steel',90,.008)
    for i in range(12):
        with at(rz=i*math.pi/6): tube([(1.0,0,.86),(1.09,0,.88),(1.114,0,.935)],.010,'steel',8,.03)
def seat(x,y,rz):
    with at((x,y,0),rz=rz): # faces +y
        box(.50,.50,.04,0,0,.02,'dark',.012); box(.08,.5,.03,-.16,0,.05,'steel',.004); box(.08,.5,.03,.16,0,.05,'steel',.004); cyl(.05,.34,0,0,.23,'Z','metal',24); cyl(.08,.05,0,0,.09,'Z','dark',24); box(.34,.34,.05,0,0,.41,'dark',.014)
        box(.50,.50,.10,0,.02,.475,'seat',.035,seg=4); 
        for s in(-1,1): box(.09,.46,.06,s*.215,.02,.525,'seat',.027,seg=3)
        with at((0,-.24,.50),rx=.16):
            box(.46,.07,.70,0,-.03,.36,'dark',.03,seg=3); box(.40,.08,.62,0,.02,.35,'seat',.035,seg=4)
            for s in(-1,1): box(.07,.12,.56,s*.205,.04,.35,'seat',.03,seg=3)
            box(.28,.09,.19,0,.02,.80,'seat',.04,seg=4); box(.05,.02,.14,-.07,-.03,.70,'steel',.003); box(.05,.02,.14,.07,-.03,.70,'steel',.003)
            for s in(-1,1): box(.045,.012,.50,s*.09,.065,.40,'orange',.003)
        for s in(-1,1): box(.055,.30,.04,s*.30,.06,.70,'seat',.018,seg=3); tube([(s*.27,-.12,.44),(s*.30,-.12,.60),(s*.30,-.04,.69)],.014,'steel',10,.05); cyl(.012,.09,s*.30,.20,.76,'Z','dark',12)
def console(w,scr,y=0):
    """a desk facing -y (the person sits at -y looking to +y): keyboard shelf, sloped panel, screens above"""
    prism([(-.10,.0),(.36,.0),(.36,1.02),(.20,1.06),(-.02,.80),(-.34,.72),(-.36,.66),(-.10,.56)],-w/2,w/2,'grey',.012,'X')
    for s in(-1,1): prism([(-.13,.0),(.39,.0),(.39,1.05),(.21,1.09),(-.01,.835),(-.37,.75),(-.385,.65),(-.13,.54)],s*w/2-.018,s*w/2+.018,'white',.008,'X')
    box(w-.12,.24,.012,0,-.185,.768,'dark',.004,rot=(.246,0,0)); r=.872; sl=math.atan2(.26,.22)
    with at((0,.09,.935),rx=sl):
        box(w-.10,.27,.014,0,0,0,'dark',.004)
        with grp('small'):
            k=int((w-.2)/.055); rnd=random.Random(int(w*100)+scr)
            for i in range(k):
                for j in range(3):
                    m=rnd.choice(('grey','grey','grey','white','orange','blue','steel')); x=-w/2+.13+i*.055; yy=-.085+j*.075
                    if rnd.random()<.18: cyl(.012,.022,x,yy,.018,'Z','metal',12)
                    elif rnd.random()<.9: box(.034,.026,.012,x,yy,.012,m,.002)
    with grp('small'):
        with at((0,-.185,.777),rx=.246):
            for g in range(max(1,int(w/.75))):
                gx=-w/2+.42+g*.75
                for i in range(12):
                    for j in range(4): box(.021,.019,.008,gx-.13+i*.024,-.036+j*.023,.004,'grey',0)
                box(.13,.10,.006,gx+.27,0,.003,'steel',.003)
    n=max(1,round(w/.72)); sw=(w-.08)/n
    for i in range(n):
        x=-w/2+.04+sw*(i+.5)
        with at((x,.30,1.30),rx=-.14):
            box(sw-.035,.05,.45,0,.02,0,'dark',.012,seg=3); screen_quad((0,-.0055,0),(0,-1,0),(0,0,1),sw-.075,.40,(scr+i)%8); box(.10,.07,.16,0,.07,-.12,'steel',.006)
        tube([(x,.36,1.18),(x,.34,1.0)],.022,'steel',12)
def bridge():
    # floor
    box(2*HWX+.4,FY+BYY+.4,.08,0,(FY-BYY)/2,-.10,'dark',0)
    for i in range(-4,5):
        for j in range(-5,5):
            x,y=i*1.0,j*1.0+.45
            if abs(x)>HWX-.2: continue
            box(.985,.985,.05,x,y,-.025,'floor',.007)
            with grp('small'):
                for a in(-.46,.46):
                    for c in(-.46,.46): cyl(.012,.004,x+a,y+c,.0015,'Z','steel',8,0)
    ring(1.42,1.46,.0,.008,'strip',96,0); ring(1.46,1.60,-.002,.012,'steel',96,.003)
    table()
    # side walls: base panels, consoles, upper panels, slanted soffit with light
    for s in(-1,1):
        X=lambda d:s*(HWX-d); f='-X' if s>0 else '+X'
        box(.06,FY+BYY,TP,X(-.03),(FY-BYY)/2,TP/2,'grey',0)
        for j in range(6):
            y=-4.45+j*1.6
            box(.05,1.52,.78,X(.03),y,.44,'white',.012); box(.05,1.52,.66,X(.03),y,1.20,'grey',.012); box(.05,1.52,.62,X(.03),y,1.88,'white',.012)
            box(.03,.9,.30,X(.06),y,.42,'dark',.006)
            with grp('small'):
                for k in range(7): box(.012,.82,.012,X(.08),y,.32+k*.034,'steel',0)
                for a in(-.70,.70):
                    for z in(.12,.76,.93,1.47,1.63,2.13): bolt(X(.057),y+a,z,'X')
            decal(X(.057),y+.5,2.02,.2,.10,(RECT['frame'],RECT['volt'],RECT['cryo'],RECT['o2'],RECT['h2o'],RECT['eng'])[j],f)
            tube([(X(.10),y-.8,2.26),(X(.10),y+.8,2.26)],.03,'metal' if j%2 else 'copper',12,cap=False); tube([(X(.10),y-.8,2.335),(X(.10),y+.8,2.335)],.018,'blue',10,cap=False)
        # ribs
        for y in(-3.65,-2.05,-.45,1.15,2.75,4.2):
            prism([(s*(HWX+.02),0),(s*(HWX-.20),0),(s*(HWX-.20),2.30),(s*(HWX-1.05),TP-.10),(s*(HWX-1.05),TP+.05),(s*(HWX+.02),TP+.05)],y-.07,y+.07,'white',.012,'Y'); prism([(s*(HWX-.195),.1),(s*(HWX-.225),.1),(s*(HWX-.225),2.32),(s*(HWX-1.03),TP-.13),(s*(HWX-1.01),TP-.09)],y-.035,y+.035,'dark',.005,'Y')
            with grp('small'):
                for z in(.3,.7,1.1,1.5,1.9): bolt(s*(HWX-.203),y+.053,z,'X'); bolt(s*(HWX-.203),y-.053,z,'X')
        # soffit
        for j in range(5):
            y=-2.85+j*1.6
            with at((s*(HWX-.60),y,2.775),ry=s*.86): box(1.02,1.40,.04,0,0,.05,'grey',.008); box(.34,1.26,.02,s*.18,0,.018,'white',.006); box(.26,1.16,.014,s*.18,0,.004,'lamp',.003); box(.36,1.26,.02,s*-.24,0,.02,'dark',.005)
        # consoles along the wall
        for y,w,sc in((1.95,1.5,0),(.35,1.5,3),(-1.25,1.5,5)):
            with at((s*(HWX-.62),y,0),rz=(-math.pi/2 if s>0 else math.pi/2)): console(w,sc+(s>0)*2)
    for s,y in((-1,1.95),(1,.35)): seat(s*(HWX-1.55),y,-s*math.pi/2+.25)
    # forward: sill, raked window frame of five panes, header
    prism([(FY-.75,0),(FY+.15,0),(FY+.15,.88),(FY-.30,.88),(FY-.75,.62)],-HWX,HWX,'grey',.015,'X'); prism([(FY-.42,.86),(FY+.2,.86),(FY+.2,.95),(FY-.40,.93)],-HWX,HWX,'white',.012,'X'); box(2*HWX-.6,.02,.012,0,FY-.415,.90,'cold',0)
    prism([(FY-.95,TP),(FY+.15,TP),(FY+.15,2.72),(FY-.55,2.72),(FY-.95,2.95)],-HWX,HWX,'white',.015,'X'); box(2*HWX-1.6,.10,.02,0,FY-.72,2.82,'dark',.004,rot=(-.52,0,0))
    for x,w in((-HWX+.16,.42),(-2.62,.15),(-.88,.12),(.88,.12),(2.62,.15),(HWX-.16,.42)):
        prism([(FY-.22,.90),(FY+.12,.90),(FY-.12,2.76),(FY-.50,2.76)],x-w/2,x+w/2,'white',.014,'X'); prism([(FY-.245,.92),(FY-.205,.92),(FY-.485,2.74),(FY-.525,2.74)],x-w*.28,x+w*.28,'dark',.004,'X')
        with grp('small'):
            for k in range(6): t=k/5; cyl(.012,.012,x+w*.36,FY-.226-.28*t,1.02+1.58*t,'Y','steel',8,.001); cyl(.012,.012,x-w*.36,FY-.226-.28*t,1.02+1.58*t,'Y','steel',8,.001)
    # two flight stations under the window
    for s in(-1,1):
        with at((s*1.75,FY-1.18,0)): console(1.45,1 if s<0 else 4)
        seat(s*1.75,FY-2.18,0)
    # ceiling
    box(2*HWX,FY+BYY+.3,.05,0,(FY-BYY)/2,TP+.03,'dark',0)
    for y in(-3.65,-2.05,-.45,1.15,2.75): box(2*(HWX-1.0),.16,.16,0,y,TP-.06,'white',.012); box(2*(HWX-1.0),.05,.02,0,y,TP-.15,'dark',.003)
    for j in range(5):
        y=-2.85+j*1.6
        for s in(-1,1):
            box(1.30,1.36,.035,s*1.0,y,TP-.03,'grey',.008); box(.20,1.16,.03,s*2.45,y,TP-.045,'white',.006); box(.14,1.06,.012,s*2.45,y,TP-.063,'lamp',.003)
            tube([(s*1.92,y-.8,TP-.11),(s*1.92,y+.8,TP-.11)],.045,'grey',14,cap=False); tube([(s*2.05,y-.8,TP-.08),(s*2.05,y+.8,TP-.08)],.018,'orange',8,cap=False)
            for a in(-.35,.35): box(.9,.02,.008,s*1.0,y+a,TP-.05,'dark',0)
        box(.36,1.6,.012,0,y,TP-.16,'steel',0)
        for k in range(8): tube([(-.14+k*.04,y-.8,TP-.14),(-.14+k*.04,y+.8,TP-.14)],.014,('rubber','dark','rubber','orange','rubber','grey','blue','rubber')[k],7,cap=False)
    # a lamp ring over the table
    ring(.92,1.12,TP-.20,TP-.12,'white',72,.012); ring(.97,1.07,TP-.206,TP-.198,'lamp',72,0)
    # back wall with its door
    box(2*HWX,.1,TP,0,-BYY,TP/2,'grey',0)
    for x in(-3.4,-2.1,2.1,3.4): box(1.2,.05,1.25,x,-BYY+.07,.72,'white',.012); box(1.2,.05,1.05,x,-BYY+.07,1.94,'white',.012); decal(x,-BYY+.0965,2.2,.24,.12,RECT['deck'] if x<0 else RECT['exit'],'+Y')
    with at((0,-BYY+.12,0),rz=math.pi): frame(1.5,2.4,.14,.16,-.08,.08,1.2,'white',.014); frame(1.24,2.14,.03,.10,-.03,.03,1.2,'rubber',.004); box(1.20,.06,2.10,0,.05,1.2,'grey',.05,seg=3); box(.30,.03,.40,0,.01,1.62,'dark',.02); box(.04,.05,.34,.44,-.01,1.12,'blue',.012)
if __name__=='__main__':
    size,spp=int(sys.argv[-2]),int(sys.argv[-1]); bpy.ops.wm.read_factory_settings(use_empty=True); PARTS.clear(); bridge()
    R='/tmp/work/room/'; o,gs=join_all(list(PARTS)); me=o.data; print('verts',len(me.vertices),'polys',len(me.polygons),flush=True)
    S={'lit':{'lamp':7.5},'dark':{'cold':4.0,'strip':1.2,'lens':1.1,'scr':.75}}
    unwrap(o,1024); setup(1024,16); F=[R+'blo_lit.npy',R+'blo_dark.npy']
    for l,f in zip(S.values(),F): bake(o,1024,l,f)
    cull(o,1024,F); unwrap(o,size); dump(o,gs,R+'bridge.npz')
    if spp:
        setup(size,spp)
        for k,l in S.items(): bake(o,size,l,R+f'blm_{k}.npy')
