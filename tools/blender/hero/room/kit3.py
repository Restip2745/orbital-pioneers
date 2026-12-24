"""Hard-surface helpers: every part keeps its material name, a box-projected uv in metres and a lightmap uv."""
import bpy,bmesh,math,random,numpy as np
from mathutils import Vector,Matrix
PARTS=[]; XF=[Matrix.Identity(4)]
MATS={ # base colour (linear), metal, rough, emission
 'white':((.62,.63,.62),0,.48,0),'grey':((.24,.255,.27),0,.55,0),'dark':((.035,.038,.043),.1,.6,0),'metal':((.42,.43,.44),1,.34,0),'steel':((.2,.21,.22),1,.45,0),'rubber':((.018,.018,.02),0,.8,0),
 'pad':((.36,.345,.31),0,.9,0),'orange':((.62,.17,.035),0,.5,0),'blue':((.03,.12,.34),.2,.4,0),'yellow':((.65,.42,.04),0,.5,0),'floor':((.085,.09,.098),.55,.5,0),
 'lamp':((.9,.9,.9),0,.5,1),'cold':((.5,.8,1),0,.5,1),'strip':((.4,.7,1),0,.5,1),'decal':((.5,.5,.5),0,.6,0),'screen':((.02,.02,.02),0,.2,0),'copper':((.55,.27,.14),1,.4,0)}
def mat(n):
    m=bpy.data.materials.get(n)
    if m: return m
    c,me,r,e=MATS[n]; m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*c,1); b.inputs['Metallic'].default_value=me; b.inputs['Roughness'].default_value=r
    if e: b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=0
    return m
class at:
    def __init__(s,loc=(0,0,0),rz=0,rx=0,ry=0,m=None): s.m=m or (Matrix.Translation(loc)@Matrix.Rotation(rz,4,'Z')@Matrix.Rotation(ry,4,'Y')@Matrix.Rotation(rx,4,'X'))
    def __enter__(s): XF.append(XF[-1]@s.m)
    def __exit__(s,*a): XF.pop()
def add(bm,m,bev=0,seg=2,smooth=40,group=None):
    if bev: 
        es=[e for e in bm.edges if len(e.link_faces)==2 and e.calc_face_angle(0)>.5]; bmesh.ops.bevel(bm,geom=es,offset=bev,segments=seg,profile=.6,affect='EDGES',clamp_overlap=True)
    bmesh.ops.transform(bm,matrix=XF[-1],verts=bm.verts)
    if XF[-1].determinant()<0: bmesh.ops.reverse_faces(bm,faces=bm.faces)
    me=bpy.data.meshes.new(m); 
    for f in bm.faces: f.smooth=True
    bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(m,me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat(m)); me.set_sharp_from_angle(angle=math.radians(smooth)); o['grp']=group or GROUP[-1]; PARTS.append(o); return o
GROUP=['bay']
def box(sx,sy,sz,x=0,y=0,z=0,m='white',b=.006,rot=None,seg=2,taper=None):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1)
    for v in bm.verts:
        v.co=Vector((v.co.x*sx,v.co.y*sy,v.co.z*sz))
        if taper and v.co.z>0: v.co.x*=taper[0]; v.co.y*=taper[1]
    if rot: bmesh.ops.rotate(bm,verts=bm.verts,matrix=Matrix.Rotation(rot[0],3,'X')@Matrix.Rotation(rot[1],3,'Y')@Matrix.Rotation(rot[2],3,'Z'))
    bmesh.ops.translate(bm,verts=bm.verts,vec=(x,y,z)); return add(bm,m,min(b,min(sx,sy,sz)*.45) if b else 0,seg)
def tube(pts,r,m='metal',n=10,bend=.05,closed=False,cap=True):
    """a pipe or hose along pts with rounded corners"""
    P=[Vector(p) for p in pts]; Q=[P[0]]
    for i in range(1,len(P)-1):
        a,b,c=P[i-1],P[i],P[i+1]; d=min(bend,(a-b).length*.45,(c-b).length*.45); s=b+(a-b).normalized()*d; e=b+(c-b).normalized()*d
        Q+=[((1-t)**2*s+2*t*(1-t)*b+t*t*e) for t in (0,.2,.4,.6,.8,1)] if d>1e-4 else [b]
    Q.append(P[-1]); bm=bmesh.new(); rings=[]; up=None
    for i,q in enumerate(Q):
        t=(Q[min(i+1,len(Q)-1)]-Q[max(i-1,0)]).normalized(); 
        if up is None: up=t.orthogonal().normalized()
        up=(up-t*up.dot(t)).normalized(); w=t.cross(up); rings.append([bm.verts.new(q+(up*math.cos(2*math.pi*k/n)+w*math.sin(2*math.pi*k/n))*r) for k in range(n)])
    for a,b in zip(rings,rings[1:]):
        for k in range(n): bm.faces.new((a[k],a[(k+1)%n],b[(k+1)%n],b[k]))
    if cap: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); return add(bm,m)
def cyl(r,h,x=0,y=0,z=0,ax='Z',m='metal',n=20,b=.002,r2=None):
    bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=n,radius1=r,radius2=r if r2 is None else r2,depth=h)
    if ax!='Z': bmesh.ops.rotate(bm,verts=bm.verts,matrix=Matrix.Rotation(math.pi/2,3,'Y' if ax=='X' else 'X'))
    bmesh.ops.translate(bm,verts=bm.verts,vec=(x,y,z)); return add(bm,m,b,1)
def prism(poly,z0,z1,m='white',b=.006,ax='Z',seg=2):
    """a flat outline pushed up from z0 to z1 (ax: the direction it is pushed)"""
    bm=bmesh.new(); f=bm.faces.new([bm.verts.new((p[0],p[1],z0)) for p in poly]); r=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(0,0,z1-z0)); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if ax=='Y': bmesh.ops.transform(bm,matrix=Matrix(((1,0,0,0),(0,0,1,0),(0,1,0,0),(0,0,0,1))),verts=bm.verts); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if ax=='X': bmesh.ops.transform(bm,matrix=Matrix(((0,0,1,0),(1,0,0,0),(0,1,0,0),(0,0,0,1))),verts=bm.verts); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    return add(bm,m,b,seg)
def sheet(fn,nu,nv,m,th=0,close=False):
    """a curved panel from fn(u,v) → point, optional thickness"""
    bm=bmesh.new(); V=[[bm.verts.new(fn(i/nu,j/nv)) for j in range(nv+1)] for i in range(nu+1)]
    for i in range(nu):
        for j in range(nv): bm.faces.new((V[i][j],V[i+1][j],V[i+1][j+1],V[i][j+1]))
    if th: bmesh.ops.solidify(bm,geom=bm.faces[:],thickness=th)
    return add(bm,m,0)
def bolt(x,y,z,ax='X',r=.007): cyl(r,.006,x,y,z,ax,'metal',6,.0012)
def decal(x,y,z,w,h,rect,face,m='decal'):
    """a flat label; face: unit outward axis '+X','-X','+Y','-Y','+Z','-Z'. rect in atlas 0..1 (x0,y0,x1,y1; y down)"""
    n={'X':Vector((1,0,0)),'Y':Vector((0,1,0)),'Z':Vector((0,0,1))}[face[1]]*(1 if face[0]=='+' else -1); up=Vector((0,0,1)) if face[1]!='Z' else Vector((0,1,0)); rt=up.cross(n); c=Vector((x,y,z))+n*.0012
    bm=bmesh.new(); u=bm.loops.layers.uv.new('UVMap'); vs=[bm.verts.new(c+rt*sx*w/2+up*sy*h/2) for sx,sy in((-1,-1),(1,-1),(1,1),(-1,1))]; f=bm.faces.new(vs)
    for l,q in zip(f.loops,((rect[0],rect[3]),(rect[2],rect[3]),(rect[2],rect[1]),(rect[0],rect[1]))): l[u].uv=(q[0],1-q[1])
    o=add(bm,m); o['fixeduv']=1; return o
def finish(name,parts,texel=1.0):
    """join; box uv in metres (kept where fixed), hard corners weighted by area"""
    for o in parts:
        me=o.data
        if not o.get('fixeduv'):
            u=me.uv_layers.new(name='UVMap'); 
            for p in me.polygons:
                n=p.normal; a=max(range(3),key=lambda i:abs(n[i]))
                for li in p.loop_indices: c=me.vertices[me.loops[li].vertex_index].co; u.data[li].uv={0:(c.y,c.z),1:(c.x,c.z),2:(c.x,c.y)}[a]
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]; bpy.ops.object.join(); o=bpy.context.view_layer.objects.active; o.name=name; m=o.modifiers.new('w','WEIGHTED_NORMAL'); m.keep_sharp=True; bpy.ops.object.modifier_apply(modifier='w'); return o
