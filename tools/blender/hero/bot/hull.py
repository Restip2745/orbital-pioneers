"""A few metres of the ark's outside, at real size, for the robot's repair; and the tool it works with. x right, y ahead, z out of the hull."""
import sys; sys.path[:0]=['/tmp/work/bot','/tmp/work/room','/tmp/work/hum']
from robot import *
import os
grp=bone
kit3.MATS['foil']=((.55,.36,.12),1,.38,0); kit3.MATS['scorch']=((.02,.018,.016),0,.9,0)
def hull():
    rnd=random.Random(11)
    curve=lambda x:-(x*x)/(2*16.0)     # the hull curves away to both sides
    for i in range(-5,6):
        for j in range(-5,8):
            x,y=i*1.5,j*1.1+.2; z=curve(x); rot=(0,math.asin(max(-1,min(1,x/16))),0)
            if (i,j)==(0,0): w=1; 
            m=rnd.choice(('white','white','white','grey','white','grey'))
            with at((x,y,z),ry=rot[1]):
                h=rnd.choice((0,0,.012,.02)); box(1.478,1.078,.06,0,0,-.03+h,m,.012)
                with grp('hull'):
                    if abs(i)<3 and -3<j<5:
                        for a in(-.69,-.35,0,.35,.69):
                            for c in(-.49,.49): cyl(.013,.006,a,c,h+.002,'Z','steel',8,.001)
                        for a in(-.69,.69): 
                            for c in(-.2,.2): cyl(.013,.006,a,c,h+.002,'Z','steel',8,.001)
                k=rnd.random()
                if (i,j) not in((0,0),(0,1),(0,-1),(-1,0),(1,0)):
                    if k<.16: box(.62,.42,.09,rnd.uniform(-.3,.3),rnd.uniform(-.2,.2),.045,'grey',.018); box(.40,.03,.02,0,.0,.10,'dark',.004)
                    elif k<.28:
                        for q in range(7): box(.9,.03,.05,0,-.27+q*.09,.03,'dark',.004)
                    elif k<.36: cyl(.16,.10,0,0,.05,'Z','white',32,.012); cyl(.10,.03,0,0,.11,'Z','dark',28,.004)
                    elif k<.46: box(1.2,.85,.03,0,0,.02+h,'foil',.012)
    # hand rails either side of the work, and a conduit
    for x in(-.80,.95):
        for y0 in(-1.5,.35,2.2): tube([(x,y0,0),(x,y0,.11),(x,y0+1.5,.11),(x,y0+1.5,0)],.016,'orange',12,.05); [box(.07,.07,.012,x,y,curve(x)+.022,'steel',.003) for y in(y0,y0+1.5)]
    tube([(1.32,-6,.02),(1.32,9,.02)],.045,'grey',14); tube([(1.43,-6,.0),(1.43,9,.0)],.028,'metal',12)
    for j in range(-6,10): box(.24,.05,.10,1.37,j*1.0,.0,'steel',.006)
    # the wound: a scorched dent, and the patch being welded over it
    cyl(.24,.004,.16,.62,.024,'Z','scorch',40,0,r2=.19); box(.36,.30,.010,.16,.62,.031,'steel',.003)
    for q,(a,b) in enumerate((((-.02,.47),(.34,.47)),((.34,.47),(.34,.77)),((.34,.77),(-.02,.77)))):
        n=30; [cyl(.0065,.005,a[0]+(b[0]-a[0])*k/n+rnd.uniform(-.001,.001),a[1]+(b[1]-a[1])*k/n+rnd.uniform(-.001,.001),.036,'Z','metal',8,.0015,r2=.004) for k in range(n)]
    # tool box strapped down, with its tether
    box(.42,.26,.17,.62,.18,.10,'orange',.02,seg=3); box(.36,.20,.02,.62,.18,.19,'dark',.006); tube([(.62-.1,.18,.19),(.62-.1,.18,.24),(.62+.1,.18,.24),(.62+.1,.18,.19)],.009,'steel',10,.03)
    tube([(.80,.10,.05),(.90,-.02,.03),(.95,.0,.11)],.006,'rubber',8,.05); decal(.62,.0495,.10,.2,.08,RECT['volt'],'-Y')
def torch():
    """held in the right hand: grip at the origin along z, nozzle along +y"""
    box(.030,.036,.125,0,0,-.01,'dark',.012,seg=3); box(.046,.17,.052,0,.045,.075,'orange',.012,seg=3); box(.036,.06,.03,0,-.05,.078,'grey',.008); cyl(.013,.10,0,.17,.072,'Y','steel',16,.002); cyl(.019,.05,0,.22,.072,'Y','copper',18,.003); cyl(.006,.035,0,.262,.072,'Y','metal',10,.001); box(.012,.02,.03,0,.03,.035,'steel',.003)
    tube([(0,-.08,.075),(0,-.16,.06),(.02,-.22,-.05),(.04,-.24,-.16)],.009,'rubber',10,.06)
def static(out,sets):
    G=glb.GLB(); mats={}
    for name,fn,ao_d in sets:
        bpy.ops.wm.read_factory_settings(use_empty=True); PARTS.clear(); GROUP[:]=[name]; fn(); o=finish(name,list(PARTS)); me=o.data
        s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=96; s.world=bpy.data.worlds.new('w'); s.world.light_settings.distance=ao_d; ca=me.color_attributes.new('ao','FLOAT_COLOR','CORNER'); me.color_attributes.active_color=ca; s.render.bake.target='VERTEX_COLORS'; bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.bake(type='AO')
        ao=np.empty(len(me.loops)*4,np.float32); me.color_attributes['ao'].data.foreach_get('color',ao); ao=np.clip(.25+.8*ao.reshape(-1,4)[:,0],0,1)
        me.calc_loop_triangles(); n=len(me.loop_triangles); L=np.empty(n*3,int); me.loop_triangles.foreach_get('loops',L); PI=np.empty(n,int); me.loop_triangles.foreach_get('polygon_index',PI); vi=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',vi); co=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3); nn=np.empty(len(me.loops)*3); me.corner_normals.foreach_get('vector',nn); nn=nn.reshape(-1,3); uv=np.empty(len(me.loops)*2); me.uv_layers['UVMap'].data.foreach_get('uv',uv); uv=uv.reshape(-1,2); mi=np.empty(len(me.polygons),int); me.polygons.foreach_get('material_index',mi); tot=0
        for k,m in enumerate(me.materials):
            t=mi[PI]==k; l=L.reshape(-1,3)[t].ravel(); v=np.concatenate([co[vi[l]],nn[l],uv[l],ao[l][:,None]],1); r=np.round(v[:,:8],3); _,f,inv=np.unique(r,axis=0,return_index=True,return_inverse=True); v=v[f]; tot+=len(v); U=v[:,6:8].copy()
            if m.name=='decal': U[:,1]=1-U[:,1]
            c=np.repeat(v[:,8:9],4,1); c[:,3]=1
            if m.name not in mats: mats[m.name]=G.material(m.name,pbrMetallicRoughness={'baseColorFactor':[1,1,1,1]})
            G.j['scenes'][0]['nodes'].append(G.node(name=f'{name}_{m.name}',mesh=G.mesh(f'{name}_{m.name}',CH.gl(v[:,:3]),CH.gl(v[:,3:6]),U,inv.reshape(-1,3),mats[m.name],col=c)))
        print(name,tot,n)
    print(G.save(out),os.path.getsize(out))
if __name__=='__main__': static('/home/user/orbital-pioneers/public/hero/hull.glb.gz',[('hull',hull,.4),('torch',torch,.05)])
