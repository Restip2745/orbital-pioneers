"""Builds the prologue's people: python char.py F|M  → suit + trims + hands; heads come per person."""
import sys; sys.path.insert(0,'/tmp/work/hum')
from people import *; from suit import *
import trims,glb,os
from mathutils import kdtree
# ── skeleton ──
MAPB=[('Hips',['root','spine05','pelvis','buttock']),('Spine1',['spine04']),('Spine2',['spine03','breast']),('Chest',['spine02','spine01']),('Neck',['neck']),('Head',['head','jaw','special','levator','oculi','oris','orbic','risor','tempor','tongue','eye'])]
def bonelist():
    b=['Hips','Spine1','Spine2','Chest','Neck','Head','Eye_L','Eye_R']; par=[-1,0,1,2,3,4,5,5]
    for s in 'LR':
        for n,p in (('Clavicle','Chest'),('UpperArm','Clavicle_'+s),('Forearm','UpperArm_'+s),('Twist','Forearm_'+s),('Hand','Twist_'+s)): par.append(b.index(p)); b.append(f'{n}_{s}')
        for f in range(1,6):
            for j in (1,2,3): par.append(b.index(f'Hand_{s}' if j==1 else f'F{f}{j-1}_{s}')); b.append(f'F{f}{j}_{s}')
        for n,p in (('Thigh','Hips'),('Shin','Thigh_'+s),('Foot','Shin_'+s),('Toe','Foot_'+s)): par.append(b.index(p)); b.append(f'{n}_{s}')
    return b,par
BONES,PAR=bonelist()
def heads(p):
    J=joints(p); h={}
    h['Hips']=(J['upperleg01.L____head']+J['upperleg01.R____head'])/2+np.array([0,0,.03]); h['Spine1']=J['spine04____head']; h['Spine2']=J['spine03____head']; h['Chest']=J['spine02____head']; h['Neck']=J['neck01____head']; h['Head']=J['head____head']
    for s in 'LR':
        h['Eye_'+s]=J[f'eye.{s}____head']; h['Clavicle_'+s]=J[f'clavicle.{s}____head']; h['UpperArm_'+s]=J[f'upperarm01.{s}____head']; h['Forearm_'+s]=J[f'lowerarm01.{s}____head']; h['Twist_'+s]=J[f'lowerarm02.{s}____head']; h['Hand_'+s]=J[f'wrist.{s}____head']
        for f in range(1,6):
            for j in (1,2,3): h[f'F{f}{j}_{s}']=J[f'finger{f}-{j}.{s}____head']
        h['Thigh_'+s]=J[f'upperleg01.{s}____head']; h['Shin_'+s]=J[f'lowerleg01.{s}____head']; h['Foot_'+s]=J[f'foot.{s}____head']; h['Toe_'+s]=J[f'toe1-1.{s}____head']*.5+J[f'toe3-1.{s}____head']*.5
    return np.array([h[b] for b in BONES])
def mhbone(n):
    s=n[-1] if n[-2:] in('.L','.R') else ''
    if n.startswith('eye.'): return 'Head'
    if n.startswith('pelvis'): return 'Hips'
    if n.startswith('clavicle'): return 'Clavicle_'+s
    if n.startswith(('shoulder','upperarm')): return 'UpperArm_'+s
    if n.startswith('lowerarm01'): return 'Forearm_'+s
    if n.startswith('lowerarm02'): return 'Twist_'+s
    if n.startswith(('wrist','metacarpal')): return 'Hand_'+s
    if n.startswith('finger'): return f'F{n[6]}{n[8]}_{s}'
    if n.startswith('upperleg'): return 'Thigh_'+s
    if n.startswith('lowerleg'): return 'Shin_'+s
    if n.startswith('foot'): return 'Foot_'+s
    if n.startswith('toe'): return 'Toe_'+s
    for b,pre in MAPB:
        if n.startswith(tuple(pre)): return b
    raise KeyError(n)
WB=np.zeros((19158,len(BONES)),np.float32)
for i,n in enumerate(BN): WB[:,BONES.index(mhbone(n))]+=W[:,i]
WB/=np.maximum(WB.sum(1,keepdims=True),1e-6)
def top4(w):
    j=np.argsort(-w,1)[:,:4]; v=np.take_along_axis(w,j,1); v/=np.maximum(v.sum(1,keepdims=True),1e-6); j[v<1e-4]=0; return j,v
# ── mesh collection ──
def gl(v): return np.stack([v[:,0],v[:,2],-v[:,1]],1)
def corners(o,uvname='UVMap'):
    """triangulated object → unique (vert,uv) corners"""
    me=o.data; me.calc_loop_triangles(); n=len(me.loop_triangles)
    li=np.empty(n*3,int); me.loop_triangles.foreach_get('loops',li); lv=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',lv)
    uv=np.empty(len(me.loops)*2,np.float32); me.uv_layers[uvname].data.foreach_get('uv',uv); uv=uv.reshape(-1,2)
    key=np.concatenate([lv[li][:,None],np.round(uv[li]*65535)],1); u,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True)
    vi=lv[li][first]; co=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',co); no=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('normal',no)
    f=uv[li][first].copy(); f[:,1]=1-f[:,1]
    return dict(pos=co.reshape(-1,3)[vi],nor=no.reshape(-1,3)[vi],uv=f,idx=inv.reshape(-1,3),vi=vi)
class Parts:
    def __init__(s): s.p=[]
    def add(s,pos,nor,uv,idx,w): s.p.append((pos,nor,uv,idx,w))
    def join(s):
        o=0; I=[]
        for a in s.p: I.append(a[3]+o); o+=len(a[0])
        return [np.concatenate([a[k] for a in s.p]) for k in range(3)]+[np.concatenate(I),np.concatenate([a[4] for a in s.p])]
def grid_mesh(P,U,close=False):
    """P[nu][nv] points; returns pos,normals,uv,idx with outward from du×dv"""
    nu,nv=P.shape[:2]; idx=[]
    for i in range(nu-1):
        for j in range(nv-1): a=i*nv+j; idx+=[[a,a+nv,a+nv+1],[a,a+nv+1,a+1]]
    du=np.gradient(P,axis=0); dv=np.gradient(P,axis=1)
    if close: d=P[1]-P[-2]; du[0]=du[-1]=d
    n=np.cross(du,dv); n/=np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-9)
    return P.reshape(-1,3),n.reshape(-1,3),U.reshape(-1,2),np.array(idx)
def presuit(p):
    """the suit before the simulation, subdivided `sub` times, to find which vertex went where"""
    import suit as S
    src=S.drape.__code__
    raise NotImplementedError
def obj_from(name,co,fi,sub):
    v=np.zeros((19158,3)); g,used=mesh(name,v,FV[fi],FU[fi],UV); g.data.vertices.foreach_set('co',co.astype(np.float32).ravel()); g.data.update()
    m=g.modifiers.new('s','SUBSURF'); m.levels=m.render_levels=sub; bpy.context.view_layer.objects.active=g
    for o in bpy.context.selected_objects: o.select_set(False)
    g.select_set(True); bpy.ops.object.modifier_apply(modifier='s'); return g
def vco(o): a=np.empty(len(o.data.vertices)*3,np.float32); o.data.vertices.foreach_get('co',a); return a.reshape(-1,3)
def near(src,q,k=1):
    t=kdtree.KDTree(len(src)); [t.insert(x,i) for i,x in enumerate(src)]; t.balance()
    return np.array([[r[1] for r in t.find_n(x,k)] for x in q]) if k>1 else np.array([t.find(x)[1] for x in q])
def fourier_loop(pts,c,ax,n=48,K=3):
    """smooth closed loop through scattered boundary points, about centre c and axis ax"""
    ax=ax/np.linalg.norm(ax); e1=np.cross(ax,[0,1,0.]); e1/=np.linalg.norm(e1); e2=np.cross(ax,e1); d=pts-c; th=np.arctan2(d@e2,d@e1); r=np.hypot(d@e1,d@e2); z=d@ax
    B=lambda t:np.stack([np.ones_like(t)]+[f(k*t) for k in range(1,K+1) for f in (np.cos,np.sin)],1)
    cr=np.linalg.lstsq(B(th),r,rcond=None)[0]; cz=np.linalg.lstsq(B(th),z,rcond=None)[0]; t=np.linspace(0,2*np.pi,n+1); rr=B(t)@cr; zz=B(t)@cz
    dirs=np.cos(t)[:,None]*e1+np.sin(t)[:,None]*e2
    return dirs,rr,zz,c,ax
def suit_parts(sex,p):
    Z=np.load(f'suit_{sex}.npz'); fi=Z['fi']; hi=obj_from('hi',np.zeros((len(Z['used']),3)),fi,2); 
    hi.data.vertices.foreach_set('co',Z['co'].astype(np.float32).ravel()); hi.data.update()
    # the light mesh: every vertex of one subdivision is also one of two
    flat=b3(P0)[Z['used']]; a=obj_from('a1',flat,fi,1); b=obj_from('b2',flat,fi,2); m=near(vco(b),vco(a)); lo=a; lo.data.vertices.foreach_set('co',Z['co'][m].astype(np.float32).ravel()); lo.data.update(); bpy.data.objects.remove(b)
    # weights: subdivide those of the body vertices the suit was cut from, softened so that cloth bends wider than skin
    base=b3(p)[Z['used']]; wb=WB[Z['used']]; c1=obj_from('c1',flat,fi,1); q=vco(c1); nn=near(flat,q,4); d=np.linalg.norm(flat[nn]-q[:,None],axis=2); w=1/(d+1e-4)**2; w/=w.sum(1,keepdims=True); wl=(wb[nn]*w[...,None]).sum(1); bpy.data.objects.remove(c1)
    E=np.array([e.vertices[:] for e in lo.data.edges]); deg=np.bincount(E.ravel(),minlength=len(wl))[:,None]
    for _ in range(5): s=np.zeros_like(wl); np.add.at(s,E[:,0],wl[E[:,1]]); np.add.at(s,E[:,1],wl[E[:,0]]); wl=.5*wl+.5*s/deg
    # hands never drive the cloth
    for s in 'LR':
        T=BONES.index('Twist_'+s)
        for i,b in enumerate(BONES):
            if b.endswith('_'+s) and (b.startswith('F') and b[1].isdigit() or b.startswith('Hand')): wl[:,T]+=wl[:,i]; wl[:,i]=0
    return lo,hi,wl
def trims_of(sex,p,lo,wl):
    J=joints(p); P=Parts(); co=vco(lo); deps=bpy.context.evaluated_depsgraph_get()
    sm=lo.copy(); sm.data=lo.data.copy(); bpy.context.scene.collection.objects.link(sm); bm=bmesh.new(); bm.from_mesh(sm.data)
    for _ in range(4): bmesh.ops.smooth_vert(bm,verts=[x for x in bm.verts if not x.is_boundary],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    tree=BVHTree.FromBMesh(bm); T0=BVHTree.FromObject(lo,deps); bm.free(); bpy.data.objects.remove(sm)
    kd=kdtree.KDTree(len(co)); [kd.insert(x,i) for i,x in enumerate(co)]; kd.balance()
    def wat(q): 
        out=[]
        for x in q: r=kd.find_n(x,4); k=np.array([1/(a[2]+1e-3) for a in r]); out.append((wl[[a[1] for a in r]]*k[:,None]).sum(0)/k.sum())
        return np.array(out)
    def panel(c,out,up,w,h,th,rect,nu=9,nv=9,edge=.004,rot=0,vr=(0,1),disc=False):
        """a sewn-on piece: rays from outside find the cloth, the edge dips into it"""
        c=np.array(c,float); out=np.array(out,float); out/=np.linalg.norm(out); up=np.array(up,float); up-=out*(up@out); up/=np.linalg.norm(up); rt=np.cross(up,out); a=math.radians(rot); up,rt=up*math.cos(a)+rt*math.sin(a),rt*math.cos(a)-up*math.sin(a)
        us=np.concatenate([[0],np.linspace(edge/w,1-edge/w,nu-2),[1]]); vs=np.concatenate([[0],np.linspace(edge/h,1-edge/h,nv-2),[1]])
        G=np.zeros((nu,nv,3)); U=np.zeros((nu,nv,2)); 
        for i,u in enumerate(us):
            for j,v in enumerate(vs):
                a_,b_=2*u-1,2*v-1
                if disc: a_,b_=a_*math.sqrt(1-b_*b_/2),b_*math.sqrt(1-a_*a_/2)
                o=c+rt*a_*.5*w+up*b_*.5*h+out*.25; best=None
                for t in (tree,T0):
                    q,n,_,_=t.ray_cast(Vector(o),Vector(-out),.5)
                    if q is not None: best=q if best is None or (np.array(q)-np.array(best))@out>0 else best
                q=np.array(best) if best is not None else c
                e=(i in(0,nu-1)) or (j in(0,nv-1)); G[i,j]=q+out*(-.004 if e else th); U[i,j]=trims.uv(rect,np.float64((a_+1)/2),np.float64(vr[0]+(vr[1]-vr[0])*(b_+1)/2))
        pos,n,uv,idx=grid_mesh(G,U); 
        if (n@out).mean()<0: idx=idx[:,::-1]; n=-n
        P.add(pos,n,uv,idx,wat(pos))
    neck=J['neck01____head']; hip=J['spine05____head']; ch=J['spine02____head']; f=np.array([0,-1,0.]); up=np.array([0,0,1.])
    top=neck[2]-.045; bot=hip[2]-.06; n=9
    for k in range(n): z0=bot+(top-bot)*k/n; z1=bot+(top-bot)*(k+1)/n; panel([0,0,(z0+z1)/2],f,up,.034,(z1-z0)+.006,.0035,'zip',5,6,.002,vr=(k/n,(k+1)/n))
    kz=neck[2]-.175; s=1 if sex=='F' else 1.1
    panel([.088*s,0,kz],f+np.array([.35,0,0]),up,.1,.105,.005,'pocket'); panel([-.088*s,0,kz],f-np.array([.35,0,0]),up,.1,.105,.005,'pocket')
    panel([.085*s,0,kz+.075],f+np.array([.3,0,.3]),up,.092,.027,.0042,'tape',9,5,.002); panel([-.085*s,0,kz+.092],f+np.array([-.3,0,.35]),up,.07,.07,.0042,'patch',11,11,.001,disc=True)
    w0=hip[2]+.06
    # belt: rays from all round
    m=40; G=np.zeros((m+1,4,3)); U=np.zeros((m+1,4,2)); 
    for i in range(m+1):
        a=2*np.pi*i/m; o=np.array([math.sin(a),-math.cos(a),0])
        for j,(dz,t) in enumerate(((-.021,-.003),(-.018,.006),(.018,.006),(.021,-.003))):
            q,_,_,_=tree.ray_cast(Vector((0,0,w0+dz))+Vector(o)*.6,Vector(-o),1); r=np.array(q) if q else o*.15+[0,0,w0+dz]; G[i,j]=r+o*t; U[i,j]=trims.uv('belt',np.float64(i%2),np.float64(j/3))
    G[-1]=G[0]; pos,nn,uv,idx=grid_mesh(G,U,True)
    if (nn*(pos-[0,0,w0])).sum(1).mean()<0: idx=idx[:,::-1]; nn=-nn
    P.add(pos,nn,uv,idx,wat(pos)); panel([0,0,w0],f,up,.052,.038,.011,'metal',5,5,.004)
    for sd,x in (('L',1),('R',-1)):
        a,b=J[f'upperarm01.{sd}____head'],J[f'lowerarm01.{sd}____head']; ax=(b-a)/np.linalg.norm(b-a); o=np.array([x*.8,-.15,.55]); 
        panel(a+(b-a)*.45,o,-ax,.075,.075 if x>0 else .052,.0042,'patch' if x>0 else 'flag',11,11,.001,disc=x>0)
        if x<0: panel(a+(b-a)*.72,o,-ax,.085,.014,.0035,'orange',7,4,.002)
        t,kn=J[f'upperleg01.{sd}____head'],J[f'lowerleg01.{sd}____head']; panel(t+(kn-t)*.62,[x*.75,-.65,0],up,.135,.165,.007,'pocket',11,11)
    # collar, cuffs and ankle bands follow the smoothed openings
    bd={v for e in lo.data.edges if e.is_loose for v in e.vertices}; cnt={}
    for pl in lo.data.polygons:
        for e in pl.edge_keys: cnt[e]=cnt.get(e,0)+1
    bv=np.array(sorted({v for e,k in cnt.items() if k==1 for v in e})); B=co[bv]
    def band(sel,c,ax,prof,rect,bone,rep=6,K=3,n=48,own=None):
        dirs,rr,zz,c,ax=fourier_loop(B[sel],c,ax,n,K); m=len(prof); G=np.zeros((n+1,m,3)); U=np.zeros((n+1,m,2))
        for j,(dr,dz,vv) in enumerate(prof): 
            G[:,j]=c+dirs*(rr+dr)[:,None]+ax*(zz+dz)[:,None]
            for i in range(n+1): q=(i*rep/n)%2; U[i,j]=trims.uv(rect,q if q<=1 else 2-q,vv)
        pos,nn,uv,idx=grid_mesh(G,U,True); rad=np.repeat(dirs,m,0); 
        jm=np.tile(np.arange(m)<m//2,n+1)
        if (nn*rad).sum(1)[jm].mean()<0: idx=idx[:,::-1]; nn=-nn
        w=wat(pos) if own is None else own(pos); P.add(pos,nn,uv,idx,w)
    ns=B[:,2]>neck[2]-.12; c=B[ns].mean(0); nax=J['head____head']-neck; nax/=np.linalg.norm(nax); nax=.6*nax+.4*up
    def collar(pos):
        w=wat(pos); k=np.clip((pos@nax-(c@nax))/.09,0,.35)[:,None]; one=np.zeros(len(BONES)); one[BONES.index('Neck')]=1; return w*(1-k)+one*k
    band(ns,c,nax,[(.004,-.012,0),(.0055,.0,.2),(.004,.018,.55),(.002,.034,.95),(-.001,.036,1),(-.004,.034,.9),(-.003,.015,.5),(-.004,-.014,0)],'cloth',None,2,3,64,collar)
    for sd,x in (('L',1),('R',-1)):
        a,b=J[f'lowerarm01.{sd}____head'],J[f'wrist.{sd}____head']; ax=(b-a)/np.linalg.norm(b-a); sel=(np.linalg.norm(B-b,axis=1)<.09)
        band(sel,B[sel].mean(0),ax,[(.003,-.03,0),(.004,-.024,.1),(.001,-.002,.6),(-.002,.012,.95),(-.005,.013,1),(-.008,.0,.8)],'rib',None,4,2,40)
        ft=J[f'foot.{sd}____head']; sel=(np.linalg.norm(B-ft-[0,0,.06],axis=1)<.12); band(sel,B[sel].mean(0),np.array([0,0,-1.]),[(.004,-.03,0),(.005,-.02,.1),(.004,.0,.5),(.002,.012,.95),(-.004,.013,1)],'rib',None,4,2,40); band(sel,B[sel].mean(0),np.array([0,0,-1.]),[(-.004,-.012,0),(-.002,.004,.15),(-.004,.03,.5),(-.007,.055,.9),(-.012,.07,1)],'black',None,4,2,40)
    boots(P,p,J)
    return P.join()
def boots(P,p,J):
    m,a,pv,r,w=proxy('shoes_shoes02',p); o,u=mesh('shoe',b3(pv),faces(a.get('faceSizes'),a['faceVerts']),faces(a.get('faceSizes'),a['faceUVs']),a['uvs'].reshape(-1,2)); c=corners(o); vi=u[c['vi']]; ww=(WB[r[vi]]*w[vi][:,:,None]).sum(1)
    U=np.clip(c['uv'],0,1); U=trims.uv('shoe',U[:,0],1-U[:,1]); P.add(c['pos'],c['nor'],U,c['idx'],np.maximum(ww,0)); print('shoe z',c['pos'][:,2].min(),c['pos'][:,2].max()); bpy.data.objects.remove(o)
def bake_normals(lo,hi,out,size=2048):
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=1; sc.cycles.device='CPU'
    im=bpy.data.images.new('n',size,size); m=bpy.data.materials.new('bk'); m.use_nodes=True; nt=m.node_tree; t=nt.nodes.new('ShaderNodeTexImage'); t.image=im; im.colorspace_settings.name='Non-Color'; nt.nodes.active=t; lo.data.materials.clear(); lo.data.materials.append(m)
    for o in bpy.context.selected_objects: o.select_set(False)
    hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active=lo
    sc.render.bake.use_selected_to_active=True; sc.render.bake.cage_extrusion=.012; sc.render.bake.max_ray_distance=.03; sc.render.bake.margin=12
    from PIL import Image
    def grab(): a=np.empty(size*size*4,np.float32); im.pixels.foreach_get(a); return a.reshape(size,size,4)[::-1,:,:3]
    bpy.ops.object.bake(type='NORMAL'); n=grab().copy()
    im2=bpy.data.images.new('ao',size,size); t.image=im2; sc.cycles.samples=24
    if not sc.world: sc.world=bpy.data.worlds.new('w')
    sc.world.light_settings.distance=.05; im=im2; bpy.ops.object.bake(type='AO'); a=grab()[...,:1].copy()
    return n,a
