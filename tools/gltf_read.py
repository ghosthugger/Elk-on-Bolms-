import json,struct,numpy as np
class GLB:
    def __init__(s,path):
        d=open(path,'rb').read(); l=struct.unpack('<I',d[12:16])[0]
        s.j=json.loads(d[20:20+l]); s.b=d[20+l+8:]
    def acc(s,i):
        j=s.j; a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
        n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        dt={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8,5122:np.int16,5120:np.int8}[a['componentType']]
        o=bv.get('byteOffset',0)+a.get('byteOffset',0); isz=np.dtype(dt).itemsize
        st=bv.get('byteStride')
        if st and st!=n*isz:
            raw=np.frombuffer(s.b,np.uint8,(a['count']-1)*st+n*isz,o)
            out=np.stack([np.frombuffer(raw[k*st:k*st+n*isz].tobytes(),dt) for k in range(a['count'])])
        else: out=np.frombuffer(s.b,dt,a['count']*n,o).reshape(-1,n)
        if a.get('normalized') and dt!=np.float32: out=np.maximum(out.astype(np.float32)/np.iinfo(dt).max,-1.0)
        return out
def qmat(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def trs(n):
    if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
    M=np.eye(4); 
    S=np.diag(n.get('scale',[1,1,1])); R=qmat(n.get('rotation',[0,0,0,1]))
    M[:3,:3]=R@S; M[:3,3]=n.get('translation',[0,0,0]); return M
def parents(j):
    P={}
    for k,n in enumerate(j['nodes']):
        for c in n.get('children',[]): P[c]=k
    return P
def world(j,local):
    P=parents(j); W={}
    def w(k):
        if k in W: return W[k]
        W[k]=(w(P[k])@local[k]) if k in P else local[k]; return W[k]
    for k in range(len(j['nodes'])): w(k)
    return W
