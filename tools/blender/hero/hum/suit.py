import sys; sys.path.insert(0,'/tmp/work/hum')
from human import *
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
BN=[b['name'] for b in BM['bones']]
def joints(p): return {k:b3(p[np.array(i)].mean(0)[None])[0] for k,i in BM['joints'].items()}
W=np.zeros((19158,len(BN)),np.float32)
for i in range(19158):
    a,b=BA['wOff'][i],BA['wOff'][i+1]; W[i,BA['wBone'][a:b]]=BA['wVal'][a:b]
FV=BA['faceVerts'].reshape(-1,4).astype(int); FU=BA['faceUVs'].reshape(-1,4).astype(int); UV=BA['uvs'].reshape(-1,2)
REG=BA['regions']
def grp(*pre): return W[:,[i for i,n in enumerate(BN) if any(n.startswith(x) for x in pre)]].sum(1)
def suit_faces(p):
    """faces of the body covered by the coverall: neck base to wrist and ankle"""
    J=joints(p); v=b3(p); keep=(REG<200).copy()
    head=grp('head','jaw','neck02','neck03','special','levator','oculi','oris','orbic','risor','tempor','tongue','eye')
    keep&=head<.35
    keep&=v[:,2]<J['neck01____head'][2]+.035+ .55*np.clip(v[:,1]-J['neck01____head'][1],-.06,.1)
    for s in 'LR':
        a,b=J[f'lowerarm02.{s}____head'],J[f'wrist.{s}____head']; d=(b-a)/np.linalg.norm(b-a)
        arm=grp('lowerarm02.'+s,'wrist.'+s,*[f'metacarpal{k}.{s}' for k in range(1,5)],*[f'finger{k}-{j}.{s}' for k in range(1,6) for j in (1,2,3)])>.3
        keep&=~(arm&(((v-b)@d)>-.005))
        f=J[f'foot.{s}____head']; leg=(grp('foot.'+s,'toe','lowerleg02.'+s)>.2)&(np.sign(v[:,0])==np.sign(f[0])); keep&=~(leg&(v[:,2]<f[2]+.045))
    return np.array([i for i in range(len(FV)) if keep[FV[i]].all()])
def drape(p,frames=70,sub=2,seed=1):
    """one-piece suit draped on the body p. Returns (low verts index into base, high object)"""
    v=b3(p); fi=suit_faces(p)
    body,_=mesh('col',v,FV[REG[FV[:,0]]<200]); 
    c=body.modifiers.new('c','COLLISION'); body.collision.thickness_outer=.004; body.collision.cloth_friction=12
    g,used=mesh('suit',v,FV[fi],FU[fi],UV)
    bm=bmesh.new(); bm.from_mesh(g.data)
    J=joints(p); cz=J['spine02____head'][2]; soft=[x for x in bm.verts if not x.is_boundary and cz-.06<x.co.z<J['neck01____head'][2]-.06 and x.co.y<.02 and abs(x.co.x)<.2]
    for _ in range(60): bmesh.ops.smooth_vert(bm,verts=soft,factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    for _ in range(14): bmesh.ops.smooth_vert(bm,verts=[x for x in bm.verts if not x.is_boundary],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    bm.to_mesh(g.data); bm.free(); g.data.update()
    tree=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get())
    J=joints(p)
    co=np.array([x.co for x in g.data.vertices]); no=np.array([x.normal for x in g.data.vertices])
    waist=J['spine05____head'][2]+.06
    for i in range(len(co)):
        loose=.009+.004*math.exp(-((co[i,2]-waist)/.05)**2*0)
        q=Vector(co[i]+no[i]*loose); h,n,_,d=tree.find_nearest(q)
        if (q-h).dot(n)<loose: q=h+n*loose
        co[i]=q
    g.data.vertices.foreach_set('co',co.astype(np.float32).ravel()); g.data.update()
    vg=g.vertex_groups.new(name='pin'); bm=bmesh.new(); bm.from_mesh(g.data); bm.verts.ensure_lookup_table()
    for x in bm.verts:
        w=1.0 if x.is_boundary else 0.0
        b=math.exp(-((x.co.z-waist)/.016)**2)*(abs(x.co.x)<.26)
        w=max(w,.5*b)
        if w>.02: vg.add([x.index],w,'REPLACE')
    bm.free()
    m=g.modifiers.new('s','SUBSURF'); m.levels=m.render_levels=sub; bpy.context.view_layer.objects.active=g; g.select_set(True); bpy.ops.object.modifier_apply(modifier='s')
    cl=g.modifiers.new('cl','CLOTH'); s=cl.settings; s.quality=7; s.mass=.35; s.tension_stiffness=s.compression_stiffness=18; s.shear_stiffness=8; s.bending_stiffness=.6; s.vertex_group_mass='pin'; s.pin_stiffness=1
    s.shrink_min=-.045; s.air_damping=2; cl.collision_settings.collision_quality=3; cl.collision_settings.distance_min=.003; cl.collision_settings.use_self_collision=False
    cl.point_cache.frame_start=1; cl.point_cache.frame_end=frames
    sc=bpy.context.scene
    for f in range(1,frames+1): sc.frame_set(f)
    bpy.ops.object.select_all(action='DESELECT'); g.select_set(True); bpy.context.view_layer.objects.active=g; bpy.ops.object.modifier_apply(modifier='cl')
    bpy.data.objects.remove(body)
    return g,used,fi
