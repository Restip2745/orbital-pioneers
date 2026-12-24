"""Paints the atlas for the suit's sewn-on parts: colour + height → normal."""
import numpy as np
from PIL import Image,ImageDraw,ImageFilter,ImageFont
S=1024
def blur(a,r):
    k=int(3*r+1); x=np.arange(-k,k+1); g=np.exp(-x*x/(2*r*r)); g/=g.sum()
    for ax in (0,1):
        p=[(k,k) if i==ax else (0,0) for i in range(a.ndim)]; b=np.pad(a,p,'wrap'); a=sum(w*np.take(b,range(i,i+a.shape[ax]),ax) for i,w in enumerate(g))
    return a.astype(np.float32)
R={ # name: x,y,w,h in pixels
 'cloth':(0,0,256,256),'pocket':(256,0,256,256),'zip':(512,0,48,512),'patch':(576,0,220,220),'tape':(576,228,220,64),'rib':(0,256,256,128),'orange':(0,384,128,64),'belt':(128,384,256,64),
 'boot':(0,512,384,384),'sole':(384,512,256,64),'flag':(808,0,200,130),'black':(808,140,64,64),'lace':(384,580,128,128),'metal':(880,140,64,64),'shoe':(512,592,432,432)}
def build(out,cloth=(43,51,68),accent=(208,98,40)):
    rng=np.random.default_rng(3)
    c=Image.new('RGB',(S,S),cloth); h=Image.new('F',(S,S),0.0); d=ImageDraw.Draw(c); H=np.zeros((S,S),np.float32)
    def box(n): x,y,w,hh=R[n]; return x,y,x+w,y+hh
    def stitch(x0,y0,x1,y1,col=(78,92,118)):
        n=int(max(abs(x1-x0),abs(y1-y0))//7)
        for i in range(n):
            a=i/n;b=(i+.6)/n; d.line([(x0+(x1-x0)*a,y0+(y1-y0)*a),(x0+(x1-x0)*b,y0+(y1-y0)*b)],fill=col,width=2)
            xm,ym=int(x0+(x1-x0)*(a+b)/2),int(y0+(y1-y0)*(a+b)/2); H[max(0,ym-1):ym+2,max(0,xm-1):xm+2]+=.8
    # pocket: bag with a flap, seams doubled
    x,y,x1,y1=box('pocket'); H[y+6:y1-6,x+6:x1-6]+=1.5; H[y+6:y+86,x+6:x1-6]+=2.2; d.rectangle([x,y+84,x1,y+88],fill=tuple(int(v*.45) for v in cloth))
    for o in (12,20): stitch(x+o,y+90,x+o,y1-o); stitch(x1-o,y+90,x1-o,y1-o); stitch(x+o,y1-o,x1-o,y1-o)
    for o in (12,): stitch(x+o,y+o,x1-o,y+o); stitch(x+o,y+76,x1-o,y+76); stitch(x+o,y+o,x+o,y+76); stitch(x1-o,y+o,x1-o,y+76)
    # zip
    x,y,x1,y1=box('zip'); d.rectangle([x,y,x1,y1],fill=tuple(int(v*.72) for v in cloth)); H[y:y1,x+4:x+18]+=2; H[y:y1,x1-18:x1-4]+=2
    stitch(x+8,y,x+8,y1); stitch(x1-8,y,x1-8,y1)
    for i in range(0,512,8):
        o=0 if (i//8)%2 else 2
        d.rectangle([x+20+o,y+i,x+26+o,y+i+4],fill=(150,152,155)); H[y+i:y+i+5,x+20+o:x+27+o]+=3
    # ribbed knit
    x,y,x1,y1=box('rib'); xs=np.arange(x1-x); H[y:y1,x:x1]+=(2.2*np.abs(np.sin(xs*np.pi/8)))[None]
    a=np.array(c); a[y:y1,x:x1]=(np.array(cloth)*.62*(.65+.5*np.abs(np.sin(xs*np.pi/8)))[None,:,None]); c=Image.fromarray(a.astype(np.uint8)); d=ImageDraw.Draw(c)
    x,y,x1,y1=box('orange'); d.rectangle([x,y,x1,y1],fill=accent); stitch(x,y+8,x1,y+8,(240,150,90)); stitch(x,y1-8,x1,y1-8,(240,150,90))
    x,y,x1,y1=box('belt'); d.rectangle([x,y,x1,y1],fill=(24,27,32)); H[y+5:y1-5,x:x1]+=2; stitch(x,y+10,x1,y+10,(60,66,74)); stitch(x,y1-10,x1,y1-10,(60,66,74))
    # mission patch: the ark over a rising world
    x,y,x1,y1=box('patch'); q=4; p=Image.new('RGB',((x1-x)*q,(y1-y)*q),cloth); pd=ImageDraw.Draw(p); W=(x1-x)*q; m=W//2; r=int(W*.47)
    pd.ellipse([m-r,m-r,m+r,m+r],fill=accent); r2=int(r*.92); pd.ellipse([m-r2,m-r2,m+r2,m+r2],fill=(14,20,38))
    disc=Image.new('L',p.size,0); ImageDraw.Draw(disc).ellipse([m-r2,m-r2,m+r2,m+r2],fill=255)
    w2=Image.new('RGB',p.size,(14,20,38)); wd=ImageDraw.Draw(w2)
    for _ in range(26): sx,sy=rng.integers(0,W,2); wd.ellipse([sx-4,sy-4,sx+4,sy+4],fill=(220,226,236))
    R3=int(r*1.15); wd.ellipse([m-R3,m+int(r*.18),m+R3,m+int(r*.18)+2*R3],fill=(196,112,70)); wd.ellipse([m-R3+16,m+int(r*.27),m+R3-16,m+int(r*.27)+2*R3],fill=(126,66,46))
    k=r/100; wd.rounded_rectangle([m-52*k,m-22*k,m+44*k,m-12*k],3*k,fill=(232,234,238)); wd.ellipse([m+6*k,m-46*k,m+26*k,m+12*k],outline=(232,234,238),width=int(5*k)); wd.polygon([(m-52*k,m-26*k),(m-68*k,m-34*k),(m-68*k,m),(m-52*k,m-8*k)],fill=(232,234,238))
    p.paste(w2,(0,0),disc); p=p.resize((x1-x,y1-y),Image.LANCZOS); c.paste(p,(x,y)); yy,xx=np.mgrid[0:y1-y,0:x1-x]; rr=np.hypot(xx-110,yy-110); H[y:y1,x:x1]+=np.where(rr<104,2.5,0)+np.where((rr<104)&(rr>95),1.5,0)+np.where(rr<95,.5*np.sin(xx*1.6)*1,0)
    d=ImageDraw.Draw(c)
    x,y,x1,y1=box('tape'); d.rectangle([x+3,y+3,x1-3,y1-3],fill=(16,19,25)); d.rectangle([x+3,y+3,x1-3,y1-3],outline=accent,width=3); H[y+3:y1-3,x+3:x1-3]+=2.5
    try: f=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf',34)
    except Exception: f=ImageFont.load_default(34)
    d.text(((x+x1)/2,(y+y1)/2),'ARK CREW',fill=(226,228,232),font=f,anchor='mm')
    x,y,x1,y1=box('flag'); d.rectangle([x+3,y+3,x1-3,y1-3],fill=(20,30,56)); d.rectangle([x+3,y+3,x1-3,y1-3],outline=(210,214,222),width=3); H[y+3:y1-3,x+3:x1-3]+=2.5
    d.arc([x+30,y+45,x1-30,y1+90],200,340,fill=(230,232,236),width=7); d.ellipse([x+88,y+28,x+112,y+52],fill=accent)
    x,y,x1,y1=box('black'); d.rectangle([x,y,x1,y1],fill=(20,22,25)); x,y,x1,y1=box('metal'); d.rectangle([x,y,x1,y1],fill=(160,163,168))
    # boots: dark technical fabric with moulded panels
    x,y,x1,y1=box('boot'); d.rectangle([x,y,x1,y1],fill=(34,37,42)); x,y,x1,y1=box('sole'); d.rectangle([x,y,x1,y1],fill=(92,95,100))
    for i in range(0,256,14): H[y:y1,x+i:x+i+8]+=3
    x,y,x1,y1=box('lace'); d.rectangle([x,y,x1,y1],fill=(27,29,33))
    for i in range(8,128,20): d.rectangle([x+16,y+i,x1-16,y+i+8],fill=(74,78,84)); H[y+i:y+i+9,x+16:x1-16]+=4
    x,y,x1,y1=box('shoe'); im=Image.open('/tmp/work/npm/ara3d-data/package/assets/textures/outfit_shoes02.jpg').convert('L').resize((x1-x,y1-y),Image.LANCZOS); g=np.asarray(im).astype(np.float32)/255
    q=np.array(c); q[y:y1,x:x1]=np.clip(np.stack([18+g*88,19+g*90,22+g*94],-1),0,255); c=Image.fromarray(q.astype(np.uint8)); H[y:y1,x:x1]=(g-blur(g,8))*9
    a=np.array(c).astype(np.float32); n=rng.normal(0,1,(S,S)); n=blur(n,.6)
    big=np.array(Image.fromarray(rng.normal(0,1,(64,64)).astype(np.float32)).resize((S,S),Image.BICUBIC)); a*=(1+.05*n+.05*big)[...,None]
    yy,xx=np.mgrid[0:S,0:S]; weave=.35*(np.sin(xx*np.pi/2)*np.sin(yy*np.pi/2)); H+=weave*.6
    Image.fromarray(np.clip(a,0,255).astype(np.uint8)).save(out+'_c.webp',quality=88)
    H=blur(H,1.0)
    gx=np.gradient(H,axis=1)*.55; gy=np.gradient(H,axis=0)*.55; nn=np.stack([-gx,gy,np.ones_like(H)],-1); nn/=np.linalg.norm(nn,axis=-1,keepdims=True)
    Image.fromarray(((nn*.5+.5)*255).astype(np.uint8)).save(out+'_n.webp',quality=90)
def uv(name,u,v):
    """u,v in 0..1 (v up) inside a named rectangle → glTF uv"""
    x,y,w,h=R[name]; e=5; return np.stack([(x+e+u*(w-2*e))/S,(y+e+(1-v)*(h-2*e))/S],-1)
if __name__=='__main__': build('/tmp/work/hum/trim')
