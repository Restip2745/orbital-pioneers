from PIL import Image,ImageDraw,ImageFont
import random
S=1024; F=lambda s,b=True:ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-'+('SemiBold' if b else 'Medium')+'.otf',s)
def build(out):
    im=Image.new('RGB',(S,S),(70,72,74)); d=ImageDraw.Draw(im); random.seed(4); w=(205,206,203); k=(28,30,33); o=(214,98,30)
    # rows of 128 px; rectangles used by the rooms are listed in RECT
    d.rectangle([0,0,255,127],fill=w); d.text((128,64),'DECK 3',font=F(62),fill=k,anchor='mm')
    d.rectangle([256,0,511,127],fill=w); d.rectangle([256,0,300,127],fill=o); d.text((405,44),'STASIS',font=F(42),fill=k,anchor='mm'); d.text((405,92),'KEEP CLEAR OF DOOR',font=F(16),fill=k,anchor='mm')
    for i in range(8): x=512+(i%4)*128; y=(i//4)*64; d.rectangle([x,y,x+127,y+63],fill=k); d.text((x+64,y+32),f'{41+i:03d}',font=F(44),fill=w,anchor='mm')
    d.rectangle([0,128,511,191],fill=(28,28,30))
    for i in range(-2,20): d.polygon([(i*40,191),(i*40+20,191),(i*40+52,128),(i*40+32,128)],fill=(222,164,26))
    d.rectangle([0,192,255,319],fill=w); d.text((12,204),'CRYO FLUID  LN2 / HE',font=F(18),fill=k); d.line([12,230,243,230],fill=k,width=2)
    for i in range(5): d.text((12,238+i*15),['MAX PRESS  0.42 MPa','VENT BEFORE SERVICE','REF  ARK-3-S-117','INSPECT EVERY 5 Y','DO NOT PAINT'][i],font=F(12,False),fill=k)
    d.rectangle([256,192,383,319],fill=(178,30,24)); d.rectangle([292,212,346,298],fill=w); d.text((319,255),'FIRE',font=F(22),fill=(178,30,24),anchor='mm')
    d.rectangle([384,192,511,319],fill=(20,120,66)); d.polygon([(410,256),(450,220),(450,242),(490,242),(490,270),(450,270),(450,292)],fill=w)
    # a pod's screen: heart, breath and temperature lines
    d.rectangle([512,128,767,319],fill=(4,10,16)); 
    import math
    for r,c in ((0,(90,220,150)),(1,(90,180,240)),(2,(240,170,80))):
        y=165+r*42; pts=[]
        for x in range(520,690,2):
            p=(x-520)/170*(5 if r==0 else 2); f=p%1; v=(math.exp(-((f-.3)/.03)**2)*15-math.exp(-((f-.36)/.03)**2)*6) if r==0 else math.sin(p*6.28)*8 if r==1 else math.sin(p*2)*2
            pts.append((x,y-v))
        d.line(pts,fill=c,width=2); d.text((700,y-10),['6','2','4.1'][r],font=F(26),fill=c)
        d.text((520,y+8),['HR /MIN','RESP /MIN','CORE °C'][r],font=F(10,False),fill=c)
    d.text((520,298),'STASIS NOMINAL',font=F(13),fill=(120,230,170))
    # a bigger engineering screen
    d.rectangle([768,128,1023,319],fill=(4,9,14))
    for i in range(9): h=random.randint(20,110); d.rectangle([782+i*16,300-h,792+i*16,300],fill=(70,150,210) if i%3 else (224,140,60))
    for i in range(8): d.text((935,142+i*20),f'{random.randint(100,999)}.{random.randint(0,9)}',font=F(13,False),fill=(130,190,225))
    d.rectangle([0,320,127,383],fill=k); d.text((64,352),'O2',font=F(40),fill=w,anchor='mm'); d.rectangle([128,320,255,383],fill=k); d.text((192,352),'H2O',font=F(40),fill=w,anchor='mm'); d.rectangle([256,320,511,383],fill=w); d.text((384,352),'28 V DC',font=F(36),fill=k,anchor='mm')
    d.rectangle([512,320,767,383],fill=w); d.text((640,352),'FRAME 12',font=F(36),fill=k,anchor='mm'); d.rectangle([768,320,1023,383],fill=(26,60,120)); d.text((896,352),'HANDHOLD',font=F(30),fill=w,anchor='mm')
    im.save(out,quality=90)
def r(x0,y0,x1,y1): e=2; return ((x0+e)/S,(y0+e)/S,(x1-e)/S,(y1-e)/S)
RECT=dict(deck=r(0,0,256,128),stasis=r(256,0,512,128),hazard=r(0,128,512,192),cryo=r(0,192,256,320),fire=r(256,192,384,320),exit=r(384,192,512,320),vitals=r(512,128,768,320),eng=r(768,128,1024,320),o2=r(0,320,128,384),h2o=r(128,320,256,384),volt=r(256,320,512,384),frame=r(512,320,768,384),hand=r(768,320,1024,384),**{f'n{i}':r(512+(i%4)*128,(i//4)*64,640+(i%4)*128,64+(i//4)*64) for i in range(8)})
if __name__=='__main__': build('/tmp/work/room/decal.webp')
