import bpy,sys,math,numpy as np
sys.path.insert(0,'/tmp/work/hum')
import mh
BM,BA=mh.load('base.pack'); TM,TA=mh.load('targets.pack')
P0=BA['positions'].reshape(-1,3).astype(float)
def u16(lo,hi): return (lo.astype(np.int32)|(hi.astype(np.int32)<<8)).astype(np.uint16).astype(np.int16)
# deltas may be split into byte planes, stored raw or zigzag/delta coded: checked below
DX,DY,DZ=[u16(TA[k+'lo'],TA[k+'hi']) for k in 'xyz']
def target(name):
    o,n,s=TM['targets'][name]
    d=np.zeros_like(P0)
    if not n: return d
    i=np.cumsum(TA['idx'][o:o+n].astype(int))
    d[i]=np.stack([((np.cumsum(D[o:o+n].astype(int))+32768)%65536)-32768 for D in(DX,DY,DZ)],1)*s
    return d
def shape(ts):
    p=P0.copy()
    for k,w in ts.items():
        if w: p+=target(k)*w
    return p
def proxy(kind_file,p):
    m,a=mh.load('proxies/'+kind_file+'.pack')
    r=a['refs'].reshape(-1,3).astype(int); w=a['weights'].reshape(-1,3); of=a['offsets'].reshape(-1,3).astype(float)
    sc=np.array([abs(p[i,k]-p[j,k])/d for k,(i,j,d) in enumerate(m['scale'])]) if m.get('scale') else np.ones(3)
    v=(p[r]*w[:,:,None]).sum(1)+of*sc
    return m,a,v,r,w
def b3(v): return np.stack([v[:,0],-v[:,2],v[:,1]],1)*0.1
def faces(sizes,fv):
    if sizes is None: return fv.reshape(-1,4)
    o=np.concatenate([[0],np.cumsum(sizes.astype(int))]).astype(int); return [fv[o[i]:o[i+1]] for i in range(len(sizes))]
def mesh(name,v,fs,uvi=None,uvs=None,keep=None):
    """faces fs (list of index arrays) with their own uv indices; unused vertices dropped. Returns obj, old->new map"""
    fs=[list(map(int,f)) for f in fs]
    if uvi is not None: uvi=[list(map(int,f)) for f in uvi]
    if keep is not None:
        k=[i for i,f in enumerate(fs) if all(keep[x] for x in f)]; fs=[fs[i] for i in k]; uvi=[uvi[i] for i in k] if uvi else None
    # degenerate quads (triangles with a repeated corner)
    out=[];ou=[]
    for i,f in enumerate(fs):
        g=[];u=[]
        for j,x in enumerate(f):
            if x not in g: g.append(x); u.append(uvi[i][j] if uvi else 0)
        if len(g)>2: out.append(g);ou.append(u)
    used=np.unique(np.concatenate([np.array(f) for f in out])); mp=-np.ones(len(v),int); mp[used]=np.arange(len(used))
    me=bpy.data.meshes.new(name); me.from_pydata(v[used].tolist(),[],[[int(mp[x]) for x in f] for f in out]); 
    if uvi:
        l=me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',np.array([uvs[x] for u in ou for x in u],dtype=np.float32).ravel())
    me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    return o,used
