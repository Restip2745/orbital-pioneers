"""Bakes the light of a repeating bay twice (ceiling lights; pod and floor lights) and saves its meshes."""
import sys,time; sys.path[:0]=['/tmp/work/room']
import room
from room import *
def join_all(parts):
    """join everything; remember each face's group and material"""
    gs=sorted({o['grp'] for o in parts}); ms=sorted({o.data.materials[0].name for o in parts})
    for o in parts:
        a=o.data.attributes.new('g','INT','FACE'); a.data.foreach_set('value',[gs.index(o['grp'])]*len(o.data.polygons)); 
    o=finish('room',parts); return o,gs
def unwrap(o,size,margin=2):
    me=o.data; u=me.uv_layers.new(name='LM'); me.uv_layers.active=u; bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=0,area_weight=0,correct_aspect=True,scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True,rotate_method='CARDINAL',margin_method='FRACTION',margin=margin/size,shape_method='CONVEX'); bpy.ops.object.mode_set(mode='OBJECT')
def setup(size,spp):
    s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles; c.device='CPU'; c.samples=spp; c.use_adaptive_sampling=False; c.max_bounces=7; c.diffuse_bounces=6; c.sample_clamp_indirect=6; c.caustics_reflective=c.caustics_refractive=False
    s.world=bpy.data.worlds.new('w'); s.world.use_nodes=True; s.world.node_tree.nodes['Background'].inputs[1].default_value=0
    s.render.bake.use_pass_direct=s.render.bake.use_pass_indirect=True; s.render.bake.use_pass_color=False; s.render.bake.margin=3; s.render.bake.margin_type='EXTEND'
def bake(o,size,lights,out):
    im=bpy.data.images.new('lm',size,size,float_buffer=True,alpha=True); im.generated_color=(0,0,0,0)
    for m in o.data.materials:
        b=m.node_tree.nodes['Principled BSDF']; b.inputs['Metallic'].default_value=0; b.inputs['Specular IOR Level'].default_value=.2; b.inputs['Emission Color'].default_value=(*MATS[m.name][0],1); b.inputs['Emission Strength'].default_value=lights.get(m.name,0)
        t=m.node_tree.nodes.get('bk') or m.node_tree.nodes.new('ShaderNodeTexImage'); t.name='bk'; t.image=im; m.node_tree.nodes.active=t
    t0=time.time(); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},use_clear=True)
    a=np.empty(size*size*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(size,size,4); np.save(out,a.astype(np.float16)); print(out,'mean',a[a[...,3]>0][:,:3].mean(0),'max',np.percentile(a[...,:3],99.5),f'{time.time()-t0:.0f}s',flush=True); bpy.data.images.remove(im)
def cull(o,size,files):
    '''faces no light ever reaches are faces nobody sees: undersides, backs, what stands behind the pods'''
    lm=np.max([np.load(f)[...,:3].max(-1) for f in files],0).astype(np.float32); me=o.data; uv=me.uv_layers['LM'].data; dead=[]
    for p in me.polygons:
        q=np.array([uv[i].uv for i in p.loop_indices]); c=q.mean(0); pts=np.concatenate([[c],c+(q-c)*.5,c+(q-c)*.9]); px=np.clip((pts*size).astype(int),0,size-1)
        if lm[px[:,1],px[:,0]].max()<.004 and me.materials[p.material_index].name not in('lamp','cold','strip','status','decal','screen','scr','lens'): dead.append(p.index)
    bm=bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); A=sum(f.calc_area() for f in bm.faces); k=[bm.faces[i] for i in dead]; B=sum(f.calc_area() for f in k); n=len(bm.faces); bmesh.ops.delete(bm,geom=k,context='FACES'); bm.to_mesh(me); bm.free(); me.uv_layers.remove(me.uv_layers['LM']); print(f'culled {len(dead)}/{n} faces, {B:.0f}/{A:.0f} m2',flush=True)
def dump(o,gs,out):
    me=o.data; me.calc_loop_triangles(); n=len(me.loop_triangles); L=np.empty(n*3,int); me.loop_triangles.foreach_get('loops',L); P=np.empty(n,int); me.loop_triangles.foreach_get('polygon_index',P)
    vi=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',vi); co=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3); nn=np.empty(len(me.loops)*3); me.corner_normals.foreach_get('vector',nn); nn=nn.reshape(-1,3)
    uv=[]; 
    for k in('UVMap','LM'): a=np.empty(len(me.loops)*2); me.uv_layers[k].data.foreach_get('uv',a); uv.append(a.reshape(-1,2))
    g=np.empty(len(me.polygons),int); me.attributes['g'].data.foreach_get('value',g); mi=np.empty(len(me.polygons),int); me.polygons.foreach_get('material_index',mi); nm=[m.name for m in me.materials]
    D={}
    for gi,gn in enumerate(gs):
        for k,mn in enumerate(nm):
            t=(g[P]==gi)&(mi[P]==k)
            if not t.any(): continue
            l=L.reshape(-1,3)[t].ravel(); v=np.concatenate([co[vi[l]],nn[l],uv[0][l],uv[1][l]],1); r=np.round(v,4); _,f,inv=np.unique(r,axis=0,return_index=True,return_inverse=True); D[f'{gn}|{mn}|v']=v[f].astype(np.float32); D[f'{gn}|{mn}|i']=inv.reshape(-1,3).astype(np.int32)
    np.savez_compressed(out,**D); print('verts',sum(len(v) for k,v in D.items() if k.endswith('|v')))
SETS={'lit':{'lamp':11.0},'dark':{'cold':5.0,'strip':1.6}}
if __name__=='__main__':
    size,spp=int(sys.argv[-2]),int(sys.argv[-1]); build()
    glass=[p for p in PARTS if p['grp'].startswith('glass')]; o,gs=join_all([p for p in PARTS if p not in glass]); me=o.data
    for i in(-3,-2,-1,1,2,3): c=bpy.data.objects.new('r',me); c.location=(0,i*L,0); bpy.context.scene.collection.objects.link(c)
    unwrap(o,1024); setup(1024,24); F=['/tmp/work/room/lo_lit.npy','/tmp/work/room/lo_dark.npy']
    for k,l,f in zip(SETS,SETS.values(),F): bake(o,1024,l,f)
    cull(o,1024,F); unwrap(o,size); a=np.empty(len(me.loops)*2); me.uv_layers['LM'].data.foreach_get('uv',a); u=a.reshape(-1,2); tot=0
    for p in me.polygons: q=u[p.loop_start:p.loop_start+p.loop_total]; x,y=q[:,0],q[:,1]; tot+=abs(np.dot(x,np.roll(y,1))-np.dot(y,np.roll(x,1)))/2
    print(f'area use {tot:.2f}, texel {math.sqrt(sum(p.area for p in me.polygons)/tot)/size*1000:.1f} mm',flush=True)
    dump(o,gs,'/tmp/work/room/bay.npz'); setup(size,spp)
    for k,l in SETS.items(): bake(o,size,l,f'/tmp/work/room/lm_{k}.npy')
    gg,gs2=join_all(glass); gg.data.uv_layers.new(name='LM'); dump(gg,gs2,'/tmp/work/room/glass.npz')
