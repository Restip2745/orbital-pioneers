from human import *
M='macrodetails/'
BODY={
 'F':({M+'caucasian-female-young':1,M+'universal-female-young-averagemuscle-averageweight':.8,M+'universal-female-young-maxmuscle-averageweight':.2,M+'proportions/female-young-averagemuscle-averageweight-idealproportions':.35},1.69),
 'M':({M+'caucasian-male-young':1,M+'universal-male-young-averagemuscle-averageweight':.75,M+'universal-male-young-maxmuscle-averageweight':.25,M+'proportions/male-young-averagemuscle-averageweight-idealproportions':.35},1.80)}
def body_of(sex):
    ts,h=BODY[sex]; p=shape(ts); k=BA['regions']<200; z=p[k,1]; p=p*(h*10/(z.max()-z.min())); p[:,1]-=p[k,1].min(); return p
