import json,struct,numpy as np,gzip
A='/tmp/work/npm/ara3d-data/package/assets/'
T={'Uint32Array':'<u4','Float32Array':'<f4','Uint8Array':'u1','Uint16Array':'<u2','Int16Array':'<i2','Int32Array':'<i4','Int8Array':'i1'}
def load(f):
    b=open(A+f,'rb').read()
    if b[:2]==b'\x1f\x8b': b=gzip.decompress(b)
    assert b[:4]==b'MHP1'
    n=struct.unpack('<I',b[4:8])[0]; h=json.loads(b[8:8+n].decode().rstrip(' \0')); o=8+n
    return h['meta'],{a['name']:np.frombuffer(b,T[a['type']],a['length'],o+a['offset']) for a in h['arrays']}
