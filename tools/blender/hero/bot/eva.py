"""The crew's pressure suit: cloth from simeva.py, with helmet, neck ring, pads, chest box, gloves and boots on it."""
import sys; sys.path[:0]=['/tmp/work/hum','/tmp/work/room','/tmp/work/bot']
from robot import *
from char import obj_from,WB,BONES,top4,corners,bake_normals,joints,vco,kdtree
from suit import FV,FU,UV,REG,BVHTree,grp as wgrp
import trims,shells; from PIL import Image
for n,c in {'glove':(.06,.063,.07),'accent':(.62,.17,.035),'cloth':(.6,.6,.58),'red':(.5,.03,.025),'visor':(.02,.014,.006)}.items(): kit3.MATS[n]=(c,0,.1 if n=='visor' else .7,0)
J=joints(p); D='/tmp/work/hum/out/'
SEG=[(f'{a}.{s}____head',f'{b}.{s}____head',r,k) for s in'LR' for a,b,r,k in(('upperarm01','lowerarm01',.13,'ua'),('lowerarm01','wrist',.11,'fa'),('upperleg01','lowerleg01',.17,'th'),('lowerleg01','foot',.14,'sh'))]
def limb(co):
    """for each point its limb piece (or ''), distance along it from the start and what is left to the end"""
    best=np.full(len(co),9.); k=np.full(len(co),'',object); s0=np.zeros(len(co)); s1=np.zeros(len(co)); trunk=(np.abs(co[:,0])<.165)&(co[:,2]>J['upperleg01.L____head'][2]-.05)
    for a,b,r,n in SEG:
        A,B=J[a],J[b]; d=B-A; l=np.linalg.norm(d); d=d/l; t=(co-A)@d; q=np.linalg.norm(co-A-np.clip(t,0,l)[:,None]*d,axis=1); m=(q<best)&(q<r)&~trunk; best[m]=q[m]; k[m]=n; s0[m]=t[m]; s1[m]=l-t[m]
    return k,s0,s1
def pleats(co):
    """rings of folds where the suit has to bend"""
    k,a,b=limb(co); h=np.zeros(len(co)); W=lambda d,w:np.clip(1-(d/w)**2,0,1)**.7
    for up,lo,w,l,amp in(('ua','fa',.075,.0215,.0040),('th','sh',.095,.0255,.0048)):
        m=k==up; h[m]+=amp*np.cos(2*np.pi*b[m]/l)*W(b[m],w); m=k==lo; h[m]+=amp*np.cos(2*np.pi*a[m]/l)*W(a[m],w)
    z=co[:,2]-(J['spine05____head'][2]+.115); m=k==''; h[m]+=.0032*np.cos(2*np.pi*z[m]/.023)*W(z[m],.055); return h
def cloth():
    Z=np.load('/tmp/work/hum/suit_E.npz'); fi=Z['fi']; used=Z['used']; C=Z['co'].astype(np.float64); hi=obj_from('hi',np.zeros((len(used),3)),fi,2)
    def put(o,c): o.data.vertices.foreach_set('co',c.astype(np.float32).ravel()); o.data.update()
    put(hi,C); E=np.array([e.vertices[:] for e in hi.data.edges]); dg=np.bincount(E.ravel(),minlength=len(C))[:,None]
    def soft(c,n):
        for _ in range(n): s=c.copy(); np.add.at(s,E[:,0],c[E[:,1]]); np.add.at(s,E[:,1],c[E[:,0]]); c=s/(dg+1)
        return c
    # the long folds down the chest calm down: this cloth is thick
    S1=soft(C,14); up=np.clip((C[:,2]-(J['spine05____head'][2]+.02))/.12,0,1)*(np.abs(C[:,0])<.19); C=C+(S1-C)*(.35+.5*up)[:,None]
    put(hi,C); no=np.empty(len(C)*3,np.float32); hi.data.vertices.foreach_get('normal',no); no=no.reshape(-1,3); base=soft(C,10)
    f0=b3(P0)[used]; a=obj_from('a1',f0,fi,1); b=obj_from('b2',f0,fi,2); t=kdtree.KDTree(len(C)); [t.insert(x,i) for i,x in enumerate(vco(b))]; t.balance(); m=np.array([t.find(x)[1] for x in vco(a)]); bpy.data.objects.remove(b); lo=a; put(lo,C[m])
    put(hi,C+no*pleats(base)[:,None])
    wb=WB[used]; c1=vco(obj_from('c1',f0,fi,1)); bpy.data.objects.remove(bpy.data.objects['c1']); t=kdtree.KDTree(len(f0)); [t.insert(x,i) for i,x in enumerate(f0)]; t.balance(); wl=np.zeros((len(c1),len(BONES)))
    for i,x in enumerate(c1):
        for q,j,d in t.find_n(x,4): wl[i]+=wb[j]/(d+1e-4)**2
    wl/=wl.sum(1,keepdims=True); e=np.array([x.vertices[:] for x in lo.data.edges]); g=np.bincount(e.ravel(),minlength=len(wl))[:,None]
    for _ in range(7): s=np.zeros_like(wl); np.add.at(s,e[:,0],wl[e[:,1]]); np.add.at(s,e[:,1],wl[e[:,0]]); wl=.5*wl+.5*s/g
    for s in'LR':
        T_=BONES.index('Twist_'+s)
        for i,n in enumerate(BONES):
            if n.endswith('_'+s) and (n[0]=='F' and n[1].isdigit() or n.startswith('Hand')): wl[:,T_]+=wl[:,i]; wl[:,i]=0
    # what pads and straps are laid on: the same, smoother
    sm=lo.copy(); sm.data=lo.data.copy(); bpy.context.scene.collection.objects.link(sm); bm=bmesh.new(); bm.from_mesh(sm.data)
    for _ in range(16): bmesh.ops.smooth_vert(bm,verts=[x for x in bm.verts if not x.is_boundary],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    tree=BVHTree.FromBMesh(bm); bm.free(); bpy.data.objects.remove(sm); return lo,hi,wl,tree
def weigher(lo,wl):
    co=vco(lo); t=kdtree.KDTree(len(co)); [t.insert(x,i) for i,x in enumerate(co)]; t.balance()
    def f(q):
        o=np.zeros((len(q),len(BONES)))
        for i,x in enumerate(q):
            r=t.find_n(x,8); k=np.array([1/(a[2]+4e-3) for a in r]); o[i]=(wl[[a[1] for a in r]]*k[:,None]).sum(0)/k.sum()
        return top4(o)
    return f
def rayS(tree,org,ctr,add=0):
    """surface where a ray from org(a,v) to ctr(a,v) meets the cloth"""
    def f(a,v):
        o,c=Vector(org(a,v)),Vector(ctr(a,v)); d=(c-o).normalized(); q,_,_,_=tree.ray_cast(o,d,(c-o).length)
        return (q if q is not None else c)-d*add
    return f
def limbS(tree,A,B,front=(0,-1,0),R=.3,add=0):
    A,B=Vector(A),Vector(B); ax=(B-A).normalized(); f=Vector(front); f=(f-ax*f.dot(ax)).normalized(); s=ax.cross(f)
    ctr=lambda a,v:A+(B-A)*v; return rayS(tree,lambda a,v:ctr(a,v)+(f*math.cos(2*math.pi*a)+s*math.sin(2*math.pi*a))*R,ctr,add)
def hard(tree):
    c=H['Chest']; ng=J['neck01____head']
    # helmet
    hc=H['Head']+Vector((0,-.022,.080)); k=lambda pts:mirror([(x,z) for x,z in pts])
    sil=polar(k([(0,.163),(.05,.157),(.095,.133),(.126,.092),(.140,.035),(.140,-.03),(.128,-.085),(.105,-.128),(.07,-.152),(0,-.160)]),soft=16); op=polar(k([(0,.098),(.045,.094),(.085,.070),(.108,.030),(.112,-.015),(.103,-.062),(.078,-.103),(.04,-.122),(0,-.126)]),soft=16)
    S=Dome(hc,sil,op,.137,.143,2.3,2.0)
    with bone('Head'):
        dome(S,'white',96); glass(S,'visor',.005,96,14); glass(S,'dark',.05)
        N=96; R=[]
        for d,o in((-.0035,.006),(-.002,-.001),(.0035,-.003),(.0075,-.001),(.0085,.004)): R.append([hc+Vector(((S.op(j/N)+d)*math.cos(2*math.pi*j/N),S.y(j/N,S.op(j/N))+o,(S.op(j/N)+d)*math.sin(2*math.pi*j/N))) for j in range(N)])
        mk(R,'grey',True,c=hc+Vector((0,.4,0)))
        W=pw((0,.075),(1,.062),(1.7,.10)); plate(S,hc,lambda v:.25-W(v),lambda v:.25+W(v),(.16,1.66),.005,'white',14,22,.004)
        # peak over the visor
        plate(S,hc,lambda v:.075,lambda v:.425,(.10,.34),.010,'white',26,6,.004)
        for s in(-1,1):
            f=(lambda a:a) if s>0 else (lambda a:.5-a); g=lambda l,r:(lambda v:f(l(v)),lambda v:f(r(v)))
            plate(S,hc,*g(pw((0,.078),(1.6,.08)),pw((0,.168),(1,.182),(1.6,.14))),(.40,1.5),.003,'white',9,14); plate(S,hc,*g(pw((0,-.13),(1.5,-.12)),pw((0,-.05),(1.5,-.05))),(.22,1.4),.003,'white',9,14)
            X=hc.x+s*.139; cyl(.047,.016,X,hc.y+.018,hc.z-.012,'X','grey',44,.003); cyl(.041,.030,X,hc.y+.018,hc.z-.012,'X','white',44,.007); cyl(.020,.035,X,hc.y+.018,hc.z-.012,'X','grey',32,.003); cyl(.009,.038,X,hc.y+.018,hc.z-.012,'X','dark',20,.002)
            # lamp and camera at the temples
            box(.022,.050,.026,hc.x+s*.129,hc.y-.040,hc.z+.066,'grey',.006,rot=(0,s*.45,s*.2)); cyl(.0085,.006,hc.x+s*.127,hc.y-.066,hc.z+.066,'Y','lamp',16,.001)
        a=.625; q=S(a+.19,.30); cyl(.011,.010,q.x,q.y,q.z,'Y','steel',22,.002); q=S(a+.215,.42); cyl(.007,.010,q.x,q.y,q.z,'Y','grey',18,.002)
        box(.012,.004,.003,hc.x-.055,S(.25-.055,.2).y+hc.y*0-.008,S(.31,.2).z,'cold',.001)
    # neck ring: the helmet turns inside it
    n0=H['Neck']; rz=hc.z-.150; ry=hc.y+.012
    with bone('Neck'),at((0,ry,rz)):
        loft([(-.030,.113,.118,0),(-.012,.117,.122,0)],'grey',56,2); loft([(-.013,.121,.126,0),(.004,.121,.126,0)],'metal',56,2); loft([(.004,.116,.121,0),(.018,.114,.119,0)],'grey',56,2); loft([(.010,.106,.112,0),(.030,.104,.110,0)],'rubber',56,2)
        for x,w,m in((-.058,.034,'steel'),(-.012,.040,'grey'),(.05,.026,'steel')): box(w,.014,.016,x,-math.sqrt(1-(x/.121)**2)*.126-.003,-.005,m,.003,rot=(0,0,x*7)); bolt(x,-math.sqrt(1-(x/.121)**2)*.126-.0115,-.005,'Y',.003)
    # cloth neck
    zc=ng[2]-.02; 
    with bone('cloth'):
        P=[]; n=56
        for z,rx,ry_,yy in((rz-.024,.112,.117,ry),(rz-.040,.121,.124,ry+.001),(rz-.054,.119,.119,ry+.007),(rz-.070,.122,.112,ry+.018),(rz-.090,.128,.100,ry+.034),(rz-.120,.135,.088,ry+.050)): P.append([Vector((rx*math.cos(2*math.pi*j/n),yy+ry_*math.sin(2*math.pi*j/n),z)) for j in range(n)])
        mk(P,'cloth',True,c=(0,0,rz-.07))
    # harness: over the shoulders, down to the box and round the back
    sc=lambda s:Vector((s*.108,.012,ng[2]-.13))
    for s in(-1,1):
        st=rayS(tree,lambda a,v,s=s:sc(s)+Vector(((a-.5)*.1*(1),-.34*math.cos(v*math.pi),.34*math.sin(v*math.pi))),lambda a,v,s=s:sc(s)+Vector(((a-.5)*.1,0,0)),.004)
        with bone('cloth'):
            hw=.27; plate(st,sc(s),lambda v:.5-hw,lambda v:.5+hw,(-.10,1.12),.004,'grey',8,34,.003)
            hw=.40; plate(st,sc(s),lambda v:.5-hw,lambda v:.5+hw,(.13,.80),.013,'white',10,24,.005)
        with bone('Chest'):
            q=st(.5,.045); box(.060,.014,.034,q.x,q.y-.010,q.z,'steel',.004); box(.042,.018,.012,q.x,q.y-.011,q.z,'dark',.003)
    ch=rayS(tree,lambda a,v:Vector(((a-.5)*.4,-.5,v)),lambda a,v:Vector(((a-.5)*.4,.05,v)),.002)
    # chest box, as in the portraits: dials, two connectors with hoses
    z=c.z+.135; y=min(ch(.5+x/.4,z+dz).y for x in(-.08,0,.08) for dz in(-.06,0,.06))-.016
    with bone('Chest'):
        box(.205,.062,.150,0,y,z,'white',.014,seg=4); box(.215,.030,.162,0,y+.016,z,'grey',.010); fy=y-.031
        box(.028,.006,.062,0,fy,z+.012,'grey',.004); [box(.014,.008,.004,0,fy-.001,z+.030-i*.012,'dark',.001) for i in range(4)]
        box(.058,.005,.026,-.058,fy,z+.044,'dark',.003); box(.024,.003,.013,-.048,fy-.0025,z+.044,'cold',.001); cyl(.0065,.008,-.076,fy-.001,z+.044,'Y','steel',18,.001)
        box(.020,.005,.008,.040,fy,z+.046,'accent',.002); cyl(.009,.012,.074,fy-.002,z+.044,'Y','steel',24,.002)
        for s,m in((-1,'red'),(1,'blue')):
            cyl(.027,.010,s*.056,fy-.002,z-.028,'Y','steel',34,.002); cyl(.0225,.026,s*.056,fy-.010,z-.028,'Y',m,34,.004)
            tube([(s*.056,fy-.018,z-.028),(s*.060,fy-.036,z-.042),(s*.072,fy-.030,z-.075)],.0135,m,20,.02); cyl(.015,.012,s*.0718,fy-.030,z-.072,'Z','steel',22,.002)
            q=ch(.5+s*.128/.4,z-.150); pts=[(s*.072,fy-.030,z-.075),(s*.078,fy-.026,z-.150),(s*.110,min(q.y,fy+.03)-.030,z-.185),(s*.130,q.y-.022,z-.150),(s*.128,q.y+.02,z-.128)];
            with bone('cloth'): tube(pts,.0118,'rubber',14,.035); q=ch(.5+s*.128/.4,z-.128); cyl(.020,.016,q.x,q.y-.004,q.z,'Y','steel',26,.003)
        cyl(.016,.014,-.062,y,z+.080,'Z','steel',26,.003); box(.050,.030,.010,-.055,y+.004,z+.077,'grey',.003); cyl(.015,.018,.055,y,z+.082,'Z','grey',26,.003)
    # shoulder pads
    for s,k_ in(('L',1),('R',-1)):
        U,F,W=H['UpperArm_'+s],H['Forearm_'+s],H['Hand_'+s]; ax=(F-U).normalized(); out=Vector((k_,0,.35)); L=(F-U).length
        A=U-ax*.055; LS=limbS(tree,A,F,out,.32,.002); LB=limbS(tree,A,F,out,.100,.002); l=(F-A).length
        with bone('cloth'):
            plate(LS,A+ax*.12,lambda v:-.235+.05*max(0,v-.45)/.2,lambda v:.235-.05*max(0,v-.45)/.2,(.12,.66),.011,'white',18,16,.005); plate(LS,A+ax*.12,lambda v:-.115,lambda v:.115,(.30,.56),.016,'white',12,10,.004)
            plate(LB,A+(F-A)*.8,lambda v:-.5,lambda v:.5,(.775,.825),.009,'accent',56,3,.003,.006)
        a_=limbS(tree,F,W,Vector((k_*.4,-.6,.8)),.3,.001)
        with bone('cloth'): plate(a_,F,lambda v:-.17,lambda v:.17,(.36,.80),.013,'grey',12,12,.005)
        with bone('Twist_'+s):
            q=a_(0,.58); n_=norm(a_,0,.58,F+(W-F)*.58); d_=(W-F).normalized()
            with fr(q+n_*.017,q+n_*.017+d_,n_.cross(d_)): box(.052,.014,.082,0,0,0,'dark',.005); box(.040,.004,.058,0,(-1 if XF[-1].col[1].to_3d().dot(n_)<0 else 1)*.0075,0,'cold',.002)
        # cuff rings and gauntlet
        with bone('Twist_'+s),fr(F,W,Vector((0,1,0))):
            l=(W-F).length; loft([(l-.052,.0455,.0455,0),(l-.032,.0465,.0465,0)],'grey',40,2); loft([(l-.032,.0490,.0490,0),(l-.018,.0490,.0490,0)],'metal',40,2)
        M=H['F31_'+s]; ac=(H['F51_'+s]-H['F21_'+s]).normalized()
        with bone('Hand_'+s),fr(W,M,ac): loft([(-.024,.0455,.0455,0),(-.006,.0445,.042,0),(.012,.0415,.034,0)],'glove',36,2.2); loft([(-.004,.0465,.0445,0),(.006,.0450,.0410,0)],'accent',36,2.2)
        # legs: pocket, stripe, knee pad, boots
        T_,K,A_=H['Thigh_'+s],H['Shin_'+s],H['Foot_'+s]; TS=limbS(tree,T_,K,Vector((k_*.9,-.55,0)),.35,.001); TB=limbS(tree,T_,K,Vector((k_*.9,-.55,0)),.145,.001); KS=limbS(tree,T_+(K-T_)*.7,K+(A_-K)*.3,Vector((k_*.12,-1,0)),.35,.002); SS=limbS(tree,K,A_,Vector((k_*.9,-.5,0)),.35,.001)
        with bone('cloth'):
            plate(TS,T_+(K-T_)*.5,lambda v:-.13,lambda v:.13,(.42,.76),.014,'cloth',12,14,.007); plate(TS,T_+(K-T_)*.5,lambda v:-.138,lambda v:.138,(.405,.49),.019,'cloth',12,5,.004); plate(TS,T_+(K-T_)*.5,lambda v:-.02,lambda v:.02,(.47,.505),.023,'grey',4,4,.002)
            plate(TB,T_+(K-T_)*.35,lambda v:-.21,lambda v:.21,(.355,.39),.008,'accent',30,3,.003,.004)
            plate(KS,K,lambda v:-.115,lambda v:.115,(.22,.80),.012,'grey',14,18,.006); plate(KS,K,lambda v:-.075,lambda v:.075,(.36,.68),.018,'dark',10,12,.005)
        with bone('Shin_'+s),fr(K,A_,Vector((1,0,0))):
            l=(A_-K).length; loft([(l-.155,.0735,.081,-.006),(l-.140,.0745,.082,-.006),(l-.10,.0675,.074,-.006),(l-.04,.060,.068,-.006),(l-.0,.056,.062,-.006)],'white',40,2.3); loft([(l-.166,.076,.0835,-.006),(l-.148,.0765,.084,-.006)],'grey',40,2.3); loft([(l-.085,.0672,.0742,-.006),(l-.066,.0650,.0720,-.006)],'dark',40,2.3)
        O=H['Toe_'+s]; d=Vector((O.x-A_.x,O.y-A_.y,0)); n_=d.length; rz_=math.atan2(d.y,d.x)+math.pi/2
        with at((A_.x,A_.y,0),rz=rz_): # -y is ahead
            def boot(secs,m,cap=True):
                with at(m=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))): loft([(-y_,w,h/2,zb+h/2) for y_,w,h,zb in secs],m,36,2.9)
            with bone('Foot_'+s):
                boot([(.088,.030,.05,.012),(.076,.042,.09,.008),(.045,.050,.125,.006),(-.01,.052,.135,.006),(-.06,.0515,.105,.006),(-n_+.02,.053,.078,.006),(-n_-.004,.054,.068,.006)],'white')
                boot([(.094,.036,.030,-.018),(.070,.049,.034,-.018),(.02,.050,.032,-.018),(-.05,.048,.030,-.018),(-n_+.01,.058,.030,-.018),(-n_-.002,.058,.030,-.018)],'rubber')
                boot([(.092,.040,.055,.006),(.070,.0515,.060,.006),(.040,.0535,.050,.006)],'grey'); box(.112,.022,.012,0,-.052,.098,'dark',.004,rot=(-.35,0,0)); box(.030,.030,.014,k_*.050,-.052,.080,'steel',.004,rot=(-.35,0,0)); box(.112,.020,.010,0,-.100,.078,'dark',.004,rot=(-.35,0,0))
            with bone('Toe_'+s):
                boot([(-n_+.012,.0525,.070,.006),(-n_-.025,.0535,.062,.006),(-n_-.060,.047,.050,.006),(-n_-.088,.032,.036,.008)],'white'); boot([(-n_-.004,.0565,.040,.004),(-n_-.040,.055,.038,.004),(-n_-.072,.045,.033,.004),(-n_-.096,.026,.026,.005)],'grey'); boot([(-n_+.004,.058,.030,-.018),(-n_-.040,.057,.030,-.018),(-n_-.075,.045,.028,-.017),(-n_-.100,.026,.024,-.014)],'rubber')
    # belt
    hz=J['spine05____head'][2]+.045; ws=rayS(tree,lambda a,v:Vector((math.sin(2*math.pi*a)*.6,-math.cos(2*math.pi*a)*.6,v)),lambda a,v:Vector((0,0,v)),.001); 
    with bone('cloth'): plate(ws,(0,0,hz),lambda v:0,lambda v:1,(hz-.021,hz+.021),.007,'dark',72,3,.003)
    with bone('Hips'):
        q=ws(0,hz); box(.062,.014,.040,0,q.y-.010,hz,'metal',.004); box(.036,.006,.018,0,q.y-.018,hz,'dark',.002)
        for s in(-1,1): q=ws(s*.21,hz-.03); box(.030,.070,.085,q.x+s*.012,q.y,hz-.048,'grey',.010,seg=3); box(.034,.058,.018,q.x+s*.013,q.y,hz-.012,'dark',.005)
    # life-support pack: thin, for use inside
    n0=len(PARTS)
    with bone('Chest'):
        by=.0; bs=rayS(tree,lambda a,v:Vector(((a-.5)*.4,.6,v)),lambda a,v:Vector(((a-.5)*.4,0,v))); by=max(bs(.5+x/.4,c.z+dz).y for x in(-.1,0,.1) for dz in(0,.1,.2,.26))
        box(.34,.105,.43,0,by+.060,c.z+.085,'white',.030,seg=4); box(.30,.03,.39,0,by+.006,c.z+.085,'grey',.010); box(.22,.012,.17,0,by+.114,c.z+.165,'grey',.006); box(.10,.012,.045,0,by+.118,c.z+.0,'dark',.004); decal(0,by+.1212,c.z+.165,.13,.065,RECT['n4'],'+Y')
        for s in(-1,1): cyl(.036,.30,s*.150,by+.050,c.z+.085,'Z','white',30,.012); cyl(.0365,.018,s*.150,by+.050,c.z+.165,'Z','accent',30,.002); cyl(.012,.03,s*.10,by+.07,c.z+.31,'Z','steel',18,.002)
        for i in range(5): box(.14,.010,.006,0,by+.119,c.z-.055+i*.0-.012*i,'dark',.002)
    for o in PARTS[n0:]: o['set']='pack'
def gloves():
    """the hands, a glove's thickness larger, nails and knuckle creases smoothed away"""
    v=b3(p); hand=np.zeros(19158,bool)
    for s in'LR':
        a,b=J[f'lowerarm02.{s}____head'],J[f'wrist.{s}____head']; d=(b-a)/np.linalg.norm(b-a); m=wgrp('lowerarm02.'+s,'wrist.'+s,*[f'metacarpal{k}.{s}' for k in range(1,5)],*[f'finger{k}-{j}.{s}' for k in range(1,6) for j in(1,2,3)])>.5; hand|=m&((v-b)@d>-.012)
    hand&=REG<200; fi=[i for i in range(len(FV)) if hand[FV[i]].all()]; o,used=mesh('glove',v,FV[fi],FU[fi],UV); me=o.data
    nr=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('normal',nr); bm=bmesh.new(); bm.from_mesh(me)
    for _ in range(3): bmesh.ops.smooth_vert(bm,verts=[x for x in bm.verts if not x.is_boundary],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    bm.to_mesh(me); bm.free(); me.update(); me.vertices.foreach_get('normal',nr); co=vco(o)+nr.reshape(-1,3)*.0042; me.vertices.foreach_set('co',co.astype(np.float32).ravel()); me.update(); c=corners(o); j,w=top4(WB[used][c['vi']]); bpy.data.objects.remove(o); return c,j,w
def posmap(lo,size=2048):
    sc=bpy.context.scene; im=bpy.data.images.new('pos',size,size,float_buffer=True); m=bpy.data.materials.new('pm'); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); t=nt.nodes.new('ShaderNodeTexImage'); t.image=im; g=nt.nodes.new('ShaderNodeNewGeometry'); e=nt.nodes.new('ShaderNodeEmission'); o=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(g.outputs['Position'],e.inputs[0]); nt.links.new(e.outputs[0],o.inputs[0]); nt.nodes.active=t
    lo.data.materials.clear(); lo.data.materials.append(m); [x.select_set(False) for x in bpy.context.selected_objects]; lo.select_set(True); bpy.context.view_layer.objects.active=lo; sc.render.engine='CYCLES'; sc.cycles.samples=1; sc.render.bake.target='IMAGE_TEXTURES'; sc.render.bake.use_selected_to_active=False; sc.render.bake.margin=12; bpy.ops.object.bake(type='EMIT')
    a=np.empty(size*size*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(size,size,4)[::-1]; return a[...,:3],a[...,3]>0
def paint(P,ok,nrm,ao):
    """seams with their stitches, and where the cloth is grey or worn, worked out per texel from its place on the body"""
    h,w=ok.shape; X=P[ok].astype(np.float64); k,a,b=limb(X); H_=np.zeros(len(X)); dark=np.zeros(len(X)); grey=np.zeros(len(X)); rng=np.random.default_rng(4)
    def seam(d,along,m,wd=.0022):
        g=np.exp(-(d/wd)**2)*m; H_[:]-=.0011*g; H_[:]+=.0007*(np.exp(-((np.abs(d)-.0045)/.0022)**2))*m; dark[:]=np.maximum(dark,.42*g)
        s=(np.abs(np.abs(d)-.0048)<.0007)*((along*1000)%4.2<2.6)*m; dark[:]=np.maximum(dark,.30*s); H_[:]+=.0003*s
    ang=np.arctan2(X[:,1],X[:,0])*.08
    for n,ss in(('ua',(.055,.175)),('fa',(.105,)),('th',(.10,.30)),('sh',(.13,.27))):
        for s in ss: seam(a-s,ang+X[:,1],k==n)
    t=k==''; seam(np.abs(X[:,0])-.060,X[:,2],t&(X[:,2]>J['spine05____head'][2]+.18)); seam(X[:,1]-.02,X[:,2],t); seam(X[:,2]-(J['spine05____head'][2]+.185),X[:,0]+X[:,1],t); seam(X[:,2]-(J['spine05____head'][2]-.03),X[:,0]+X[:,1],t)
    for n,wd in(('ua',.065),('fa',.0)): grey=np.maximum(grey,(k==n)*(b<wd))
    grey=np.maximum(grey,((k=='th')&(b<.08))|((k=='sh')&(a<.075))|((k=='fa')&(a<.06))); grey=np.maximum(grey,(t&(np.abs(X[:,2]-(J['spine05____head'][2]+.115))<.058)))
    full=np.zeros((h,w)); full[ok]=H_; d=np.gradient(P,axis=(0,1)); mu=np.linalg.norm(d[1],axis=-1); mv=np.linalg.norm(d[0],axis=-1); gx=np.gradient(full,axis=1)/np.clip(mu,2e-4,.01); gy=np.gradient(full,axis=0)/np.clip(mv,2e-4,.01); gx=np.clip(gx,-.7,.7)*ok; gy=np.clip(gy,-.7,.7)*ok
    n=nrm*2-1; n=np.stack([n[...,0]-gx,n[...,1]+gy,n[...,2]],-1); n/=np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-6)
    noise=sum(trims.blur(rng.normal(0,1,(h,w)).astype(np.float32),r)*r*s for r,s in((40,.5),(9,.25))); full[:]=0; full[ok]=dark; g=np.zeros((h,w)); g[ok]=grey
    g=trims.blur(g.astype(np.float32),1.2); base=np.array([.735,.735,.715])*(1-g[...,None])+np.array([.35,.36,.375])*g[...,None]; low=np.zeros((h,w)); low[ok]=np.clip(1-X[:,2]/.55,0,1)*.10
    c=base*(1-full[...,None])*(1+np.clip(noise,-2,2)*.035)[...,None]*(1-low)[...,None]*(.80+.20*ao[...,:1]); srgb=np.clip(c,0,1)**(1/2.2)*1.0
    return n,srgb
def build(look=True):
    global LO,WL
    bpy.ops.wm.read_factory_settings(use_empty=True); PARTS.clear(); GROUP[:]=['Hips']; lo,hi,wl,tree=cloth(); LO,WL=lo,wl; hard(tree)
    if look:
        lo.hide_render=True; hi.data.materials.append(mat('cloth')); c,_,_=gloves(); me=bpy.data.meshes.new('gl'); me.from_pydata(c['pos'].tolist(),[],c['idx'].tolist()); me.materials.append(mat('glove')); o=bpy.data.objects.new('gl',me); bpy.context.scene.collection.objects.link(o); [setattr(q,'use_smooth',True) for q in me.polygons]
    return lo,hi,wl
if __name__=='__main__':
    lo,hi,wl=build(False); [o.hide_set(True) or setattr(o,'hide_render',True) for o in PARTS]
    n,a=bake_normals(lo,hi,None); P,ok=posmap(lo); nn,col=paint(P,ok,n,a); sv=lambda x,f,q:Image.fromarray((np.clip(x,0,1)*255).astype(np.uint8)).save(D+f,quality=q,method=6)
    sv(nn*.5+.5,'eva_n.webp',84); sv(col,'eva_c.webp',84); sv(np.repeat(a[...,:1],3,-1)[::2,::2],'eva_ao.webp',78)
    c=corners(lo); j,w=top4(wl[c['vi']]); gc,gj,gw=gloves(); wt=weigher(lo,wl)
    def extra(G,sid):
        m=G.material('suit',pbrMetallicRoughness={'baseColorTexture':{'index':G.image(D+'eva_c.webp')},'metallicFactor':0,'roughnessFactor':.82},normalTexture={'index':G.image(D+'eva_n.webp')},occlusionTexture={'index':G.image(D+'eva_ao.webp')})
        G.j['scenes'][0]['nodes'].append(G.node(name='eva_suit',mesh=G.mesh('eva_suit',CH.gl(c['pos']),CH.gl(c['nor']),c['uv'],c['idx'],m,j,w),skin=sid))
        G.j['scenes'][0]['nodes'].append(G.node(name='eva_glove',mesh=G.mesh('eva_glove',CH.gl(gc['pos']),CH.gl(gc['nor']),gc['uv']*np.array([9,9]),gc['idx'],G.material('glove'),gj,gw,col=np.ones((len(gc['pos']),4))),skin=sid))
    # the cloth shades the pads and the pads each other
    for o in PARTS: o.hide_set(False); o.hide_render=False
    lo.data.materials.clear(); lo.hide_render=False; bpy.data.objects.remove(hi)
    export('/home/user/orbital-pioneers/public/hero/suit.glb.gz','eva',wt,extra)
