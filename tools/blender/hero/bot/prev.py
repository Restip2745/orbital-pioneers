"""quick look: python prev.py OUT module [views]"""
import sys; sys.path[:0]=['/tmp/work/hum','/tmp/work/room','/tmp/work/bot']
import importlib,bpy,math; from mathutils import Vector
out=sys.argv[1]; m=importlib.import_module(sys.argv[2]); m.build()
import kit3
s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=20; s.cycles.use_denoising=True; s.render.resolution_x=620; s.render.resolution_y=820
s.world=s.world or bpy.data.worlds.new('w'); s.world.use_nodes=True; s.world.node_tree.nodes['Background'].inputs[0].default_value=(.35,.4,.45,1); s.world.node_tree.nodes['Background'].inputs[1].default_value=.5
l=bpy.data.lights.new('a','AREA'); l.energy=60; l.size=1.2; o=bpy.data.objects.new('a',l); o.location=(-1.6,-2,3); o.rotation_euler=(Vector((0,0,1.4))-o.location).to_track_quat('-Z','Y').to_euler(); s.collection.objects.link(o)
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); s.collection.objects.link(co); s.camera=co
V={'bust':((0,-2,1.58),(0,0,1.52),62),'q':((-1.2,-1.6,1.75),(0,0,1.48),55),'side':((2,0,1.55),(0,0,1.5),55),'back':((.9,1.8,1.7),(0,0,1.45),50),'full':((0,-4.2,1.1),(0,0,.92),68),'fullq':((-2.4,-3.4,1.3),(0,0,.92),66),'hand':((.7,-1.1,1.0),(.45,-.1,.95),70),'legs':((-1.2,-1.8,.6),(0,0,.45),60)}
fs=[]
for v in (sys.argv[3] if len(sys.argv)>3 else 'bust,q,side,fullq').split(','):
    p,t,f=V[v]; co.location=p; co.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler(); c.lens=f; s.render.filepath=f'/tmp/work/prev_{v}.png'; bpy.ops.render.render(write_still=True); fs.append(s.render.filepath)
from PIL import Image
I=[Image.open(f).convert('RGB') for f in fs]; W=Image.new('RGB',(620*len(I),820)); [W.paste(i,(620*k,0)) for k,i in enumerate(I)]; W.save(f'/tmp/work/{out}.jpg',quality=88)
