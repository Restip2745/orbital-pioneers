"""Small GLB writer: quantised skinned meshes with morph targets, bones resting unrotated."""
import json,struct,numpy as np
class GLB:
    def __init__(s): s.j={'asset':{'version':'2.0','generator':'orbital-dawn'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'accessors':[],'bufferViews':[],'materials':[],'images':[],'textures':[],'samplers':[{'wrapS':10497,'wrapT':10497}],'extensionsUsed':['KHR_mesh_quantization'],'extensionsRequired':['KHR_mesh_quantization']}; s.b=bytearray()
    def view(s,data,target=None):
        while len(s.b)%4: s.b.append(0)
        v={'buffer':0,'byteOffset':len(s.b),'byteLength':len(data)}
        if target: v['target']=target
        s.b+=data; s.j['bufferViews'].append(v); return len(s.j['bufferViews'])-1
    def acc(s,a,ct,ty,norm=False,mm=False,target=34962):
        a=np.ascontiguousarray(a); n=len(a)
        # attributes must be 4-byte aligned
        if a.ndim==2 and (a.itemsize*a.shape[1])%4:
            pad=(4-(a.itemsize*a.shape[1])%4)//a.itemsize; w=np.zeros((n,a.shape[1]+pad),a.dtype); w[:,:a.shape[1]]=a; v=s.view(w.tobytes(),target); s.j['bufferViews'][v]['byteStride']=w.shape[1]*a.itemsize
        else: v=s.view(a.tobytes(),target)
        d={'bufferView':v,'componentType':ct,'count':n,'type':ty}
        if norm: d['normalized']=True
        if mm: d['min']=a.min(0).tolist(); d['max']=a.max(0).tolist()
        s.j['accessors'].append(d); return len(s.j['accessors'])-1
    def image(s,path):
        v=s.view(open(path,'rb').read()); s.j['images'].append({'bufferView':v,'mimeType':'image/webp' if path.endswith('webp') else 'image/jpeg' if path.endswith('jpg') else 'image/png'})
        s.j['textures'].append({'sampler':0,'source':len(s.j['images'])-1}); return len(s.j['textures'])-1
    def material(s,name,**k): s.j['materials'].append({'name':name,**k}); return len(s.j['materials'])-1
    def mesh(s,name,pos,nor,uv,idx,mat,joints=None,weights=None,morphs=None,uv2=None,col=None):
        at={'POSITION':s.acc(pos.astype('<f4'),5126,'VEC3',mm=True),'NORMAL':s.acc(np.round(np.clip(nor,-1,1)*127).astype('i1'),5120,'VEC3',True)}
        if uv is not None: at['TEXCOORD_0']=s.acc(uv.astype('<f4'),5126,'VEC2') if uv.min()<0 or uv.max()>1 else s.acc(np.round(uv*65535).astype('<u2'),5123,'VEC2',True)
        if uv2 is not None: at['TEXCOORD_1']=s.acc(np.round(np.clip(uv2,0,1)*65535).astype('<u2'),5123,'VEC2',True)
        if col is not None: at['COLOR_0']=s.acc(np.round(np.clip(col,0,1)*255).astype('u1'),5121,'VEC4',True)
        if joints is not None:
            at['JOINTS_0']=s.acc(joints.astype('u1'),5121,'VEC4'); w=np.round(weights*255).astype(int); w[:,0]+=255-w.sum(1); at['WEIGHTS_0']=s.acc(w.astype('u1'),5121,'VEC4',True)
        ix=idx.ravel(); big=len(pos)>65535
        pr={'attributes':at,'indices':s.acc(ix.astype('<u4' if big else '<u2'),5125 if big else 5123,'SCALAR',target=34963),'material':mat}
        m={'name':name,'primitives':[pr]}
        if morphs:
            pr['targets']=[{'POSITION':s.acc(d.astype('<f4'),5126,'VEC3',mm=True)} for d in morphs.values()]; m['extras']={'targetNames':list(morphs)}; m['weights']=[0]*len(morphs)
        s.j['meshes'].append(m); return len(s.j['meshes'])-1
    def node(s,**k): s.j['nodes'].append(k); return len(s.j['nodes'])-1
    def skin(s,bones,parents,heads):
        """bones resting unrotated at `heads` (glTF axes)"""
        ids=[]
        for i,b in enumerate(bones):
            t=heads[i]-(heads[parents[i]] if parents[i]>=0 else 0); ids.append(s.node(name=b,translation=[float(x) for x in t]))
        for i in range(len(bones)):
            if parents[i]>=0: s.j['nodes'][ids[parents[i]]].setdefault('children',[]).append(ids[i])
        ib=np.tile(np.eye(4,dtype='<f4'),(len(bones),1,1)); ib[:,3,:3]=-heads
        a=s.acc(ib.reshape(len(bones),16),5126,'MAT4',target=None)
        s.j.setdefault('skins',[]).append({'joints':ids,'inverseBindMatrices':a,'skeleton':ids[0]}); return len(s.j['skins'])-1,ids[0]
    def save(s,path):
        for k in ('images','textures','materials'): 
            if not s.j[k]: del s.j[k]
        while len(s.b)%4: s.b.append(0)
        s.j['buffers']=[{'byteLength':len(s.b)}]; j=json.dumps(s.j,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
        d=struct.pack('<III',0x46546C67,2,28+len(j)+len(s.b))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(s.b),0x004E4942)+bytes(s.b)
        import gzip; open(path,'wb').write(gzip.compress(d,9,mtime=0) if path.endswith('.gz') else d); return len(d)
