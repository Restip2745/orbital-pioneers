"""Room pieces and their baked light → deck.glb.gz + light maps, and the small tiling surfaces."""
import sys,glob; sys.path[:0]=['/tmp/work/hum','/tmp/work/room']
import numpy as np,cv2,glb,os,json
from PIL import Image
OUT='/home/user/orbital-pioneers/public/hero/'
def gl(v): return np.stack([v[:,0],v[:,2],-v[:,1]],1)
def lightmap(npy,out,rng,size,q=90):
    a=np.load(npy).astype(np.float32)[::-1]; m=(a[...,3]>.5).astype(np.float32); c=np.nan_to_num(np.clip(a[...,:3],0,rng)); lv=[(c*m[...,None],m)]
    while lv[-1][1].shape[0]>4: x,w=lv[-1]; h=x.shape[0]//2; lv.append((cv2.resize(x,(h,h),interpolation=cv2.INTER_AREA),cv2.resize(w,(h,h),interpolation=cv2.INTER_AREA)))
    f=None
    for x,w in reversed(lv):
        base=x/np.maximum(w,1e-4)[...,None]
        if f is None: f=base; continue
        up=cv2.resize(f,(x.shape[1],x.shape[0]),interpolation=cv2.INTER_LINEAR); k=np.clip(w*4,0,1)[...,None]; f=base*k+up*(1-k)
    e=np.clip((f/rng)**(1/2.2)*255+.5,0,255).astype(np.uint8); e=cv2.fastNlMeansDenoisingColored(cv2.cvtColor(e,cv2.COLOR_RGB2BGR),None,3,4,5,13)
    if size!=e.shape[0]: e=cv2.resize(e,(size,size),interpolation=cv2.INTER_AREA)
    Image.fromarray(cv2.cvtColor(e,cv2.COLOR_BGR2RGB)).save(out,quality=q,method=6); print(out,os.path.getsize(out))
def blur(a,s): return cv2.GaussianBlur(np.pad(a,64,mode='wrap'),(0,0),s)[64:-64,64:-64]
def normal(h,k): gx=(np.roll(h,-1,1)-np.roll(h,1,1))*k; gy=(np.roll(h,-1,0)-np.roll(h,1,0))*k; n=np.stack([-gx,gy,np.ones_like(h)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True); return Image.fromarray(((n*.5+.5)*255).astype(np.uint8))
def tiles():
    N=512; r=np.random.default_rng(3); g=lambda s:(lambda b:b/b.std())(blur(r.normal(0,1,(N,N)).astype(np.float32),s))
    peel=g(2.2)*.5+g(5)*.5; scr=np.zeros((N,N),np.float32)
    for _ in range(70):
        x,y=r.integers(0,N,2); a=r.uniform(0,3.14); l=r.uniform(15,120); w=np.zeros((N*3,N*3),np.float32); cv2.line(w,(int(N+x),int(N+y)),(int(N+x+np.cos(a)*l),int(N+y+np.sin(a)*l)),float(r.uniform(.3,1)),1,cv2.LINE_AA); scr+=sum(w[i*N:(i+1)*N,j*N:(j+1)*N] for i in range(3) for j in range(3))
    normal(peel*.05-scr*.35,1.0).save(OUT+'paint_n.webp',quality=86)
    smudge=np.clip(.5+.13*g(22)+.09*g(7)+.05*g(1.5)-.25*np.clip(scr,0,1),0,1); grime=np.clip(.5+.16*g(40)+.1*g(12)+.05*g(3),0,1); Image.fromarray((np.stack([smudge,grime,np.clip(scr,0,1)],-1)*255).astype(np.uint8)).save(OUT+'wear.webp',quality=84)
    y,x=np.mgrid[0:N,0:N]/N; k=8; c=lambda u,v:np.exp(-((((u*k)%1-.5)*1.0+((v*k)%1-.5))**2*60+(((u*k)%1-.5)-((v*k)%1-.5))**2*9)); d=lambda u,v:np.exp(-((((u*k)%1-.5)-((v*k)%1-.5))**2*60+(((u*k)%1-.5)+((v*k)%1-.5))**2*9)); h=c(x,y)+d(x+.5/k,y)+d(x,y+.5/k)*1+c(x+.5/k,y+.5/k)
    normal(np.clip(h,0,.7).astype(np.float32)*3+peel*.05,1.0).save(OUT+'tread_n.webp',quality=86)
    k=64; w=np.sin(x*k*2*np.pi)*np.sin(y*k*2*np.pi); normal((np.abs(w)**.7*.8).astype(np.float32)+g(6)*.08,1.0).save(OUT+'weave_n.webp',quality=84)
def mesh_file(srcs,out):
    G=glb.GLB(); mats={}; root=[]
    for f in srcs:
        D=np.load(f)
        for k in sorted(x[:-2] for x in D.files if x.endswith('|v')):
            g,m=k.split('|'); v,i=D[k+'|v'],D[k+'|i']; mats.setdefault(m,None)
            if mats[m] is None: mats[m]=G.material(m,pbrMetallicRoughness={'baseColorFactor':[1,1,1,1]})
            uv=np.stack([v[:,6],1-v[:,7]],1) if m in('decal','screen','scr') else v[:,6:8]; uv2=np.stack([v[:,8],1-v[:,9]],1)
            root.append(G.node(name=f'{g}|{m}',mesh=G.mesh(f'{g}|{m}',gl(v[:,:3]),gl(v[:,3:6]),uv,i,mats[m],uv2=uv2)))
    G.j['scenes'][0]['nodes']=root; n=G.save(out); print(out,n,os.path.getsize(out),len(root),'meshes')
if __name__=='__main__':
    os.makedirs(OUT,exist_ok=True); R='/tmp/work/room/'
    if 'tiles' in sys.argv: tiles(); Image.open(R+'decal.webp').save(OUT+'decal.webp',quality=88)
    if 'deck' in sys.argv: mesh_file([R+'bay.npz',R+'glass.npz'],OUT+'deck.glb.gz')
    if 'lit' in sys.argv: lightmap(R+'lm_lit.npy',OUT+'deck-lit.webp',6,2048)
    if 'dark' in sys.argv: lightmap(R+'lm_dark.npy',OUT+'deck-dark.webp',3,1024)
    if 'bridge' in sys.argv: mesh_file([R+'bridge.npz'],OUT+'bridge.glb.gz')
    if 'blit' in sys.argv: lightmap(R+'blm_lit.npy',OUT+'bridge-lit.webp',5,2048)
    if 'bdark' in sys.argv: lightmap(R+'blm_dark.npy',OUT+'bridge-dark.webp',2,2048)
