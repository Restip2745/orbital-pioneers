"""The pressure suit's soft layer: fuller than the cabin suit, blown up a little and left to wrinkle."""
import sys; sys.path.insert(0,'/tmp/work/hum')
from people import *; from suit import *
import suit as S
def loosen(co,J):
    """how far the cloth stands off the body (m) at each point"""
    out=np.full(len(co),.020)
    def seg(a,b,r0,r1,rad):
        a,b=J[a],J[b]; d=b-a; t=np.clip(((co-a)@d)/(d@d),0,1); q=np.linalg.norm(co-a-t[:,None]*d,axis=1); m=q<rad; out[m]=np.maximum(out[m]*0,(r0+(r1-r0)*t)[m])
    for s in'LR':
        seg(f'upperarm01.{s}____head',f'lowerarm01.{s}____head',.018,.016,.085); seg(f'lowerarm01.{s}____head',f'wrist.{s}____head',.017,.013,.075)
        seg(f'upperleg01.{s}____head',f'lowerleg01.{s}____head',.018,.024,.12); seg(f'lowerleg01.{s}____head',f'foot.{s}____head',.022,.024,.10)
    return out
bpy.ops.wm.read_factory_settings(use_empty=True); p=body_of('M'); J=joints(p); v=b3(p); fi=suit_faces(p)
body,_=mesh('col',v,FV[REG[FV[:,0]]<200]); body.modifiers.new('c','COLLISION'); body.collision.thickness_outer=.004; body.collision.cloth_friction=10
g,used=mesh('suit',v,FV[fi],FU[fi],UV); bm=bmesh.new(); bm.from_mesh(g.data)
for _ in range(26): bmesh.ops.smooth_vert(bm,verts=[x for x in bm.verts if not x.is_boundary],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
bm.to_mesh(g.data); bm.free(); g.data.update(); tree=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get())
co=np.array([x.co for x in g.data.vertices]); no=np.array([x.normal for x in g.data.vertices]); lo=loosen(co,J)
E=np.array([e.vertices[:] for e in g.data.edges]); dg=np.bincount(E.ravel(),minlength=len(co))
for _ in range(12): s=lo.copy(); np.add.at(s,E[:,0],lo[E[:,1]]); np.add.at(s,E[:,1],lo[E[:,0]]); lo=s/(dg+1)
for i in range(len(co)):
    q=Vector(co[i]+no[i]*lo[i]); h,n,_,d=tree.find_nearest(q)
    if (q-h).dot(n)<lo[i]: q=h+n*lo[i]
    co[i]=q
g.data.vertices.foreach_set('co',co.astype(np.float32).ravel()); g.data.update(); vg=g.vertex_groups.new(name='pin')
for x in g.data.vertices: x.co=co[x.index]
bm=bmesh.new(); bm.from_mesh(g.data)
waist=J['spine05____head'][2]+.06; EL=[J[f'lowerarm01.{s}____head'] for s in'LR']; KN=[J[f'lowerleg01.{s}____head'] for s in'LR']
for x in bm.verts:
    w=1.0 if x.is_boundary else 0.0; w=max(w,.45*math.exp(-((x.co.z-waist)/.018)**2)*(abs(x.co.x)<.26),.10)
    vg.add([x.index],w,'REPLACE')
bm.free()
m=g.modifiers.new('s','SUBSURF'); m.levels=m.render_levels=2; bpy.context.view_layer.objects.active=g; g.select_set(True); bpy.ops.object.modifier_apply(modifier='s')
cl=g.modifiers.new('cl','CLOTH'); s=cl.settings; s.quality=8; s.mass=.4; s.tension_stiffness=s.compression_stiffness=22; s.shear_stiffness=9; s.bending_stiffness=1.6; s.vertex_group_mass='pin'; s.pin_stiffness=.6; s.shrink_min=-.075; s.air_damping=2; s.use_pressure=True; s.uniform_pressure_force=1.1
cl.collision_settings.collision_quality=3; cl.collision_settings.distance_min=.003; cl.point_cache.frame_start=1; cl.point_cache.frame_end=45
for f in range(1,46): bpy.context.scene.frame_set(f)
bpy.ops.object.select_all(action='DESELECT'); g.select_set(True); bpy.context.view_layer.objects.active=g; bpy.ops.object.modifier_apply(modifier='cl')
np.savez('/tmp/work/hum/suit_E.npz',co=np.array([x.co for x in g.data.vertices]),used=used,fi=fi); print('done')
