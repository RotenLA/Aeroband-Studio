import struct
def entries(d,pos):
    n=struct.unpack_from('<I',d,pos)[0];pos+=4;out=[]
    if n>100000: raise ValueError('bad count')
    for _ in range(n):
        off,size=struct.unpack_from('<II',d,pos);pos+=8
        e=d.index(b'\0',pos);name=d[pos:e].decode('latin1');pos=e+1
        out.append((name,off,size))
    return out
def walk(d,pos,prefix=''):
    for name,off,size in entries(d,pos):
        if name.endswith(('.mid','.midinfo')): yield prefix+name,off,size
        elif size==0 and off!=0xFFFFFFFF and off<len(d): yield from walk(d,off,prefix+name+'/')
def root(d):
    if b"MIDI\0" not in d[:64]: return []
    base=d.index(b"MIDI\0")+5
    for p in (base,64):
        try:
            l=list(walk(d,p))
            if l: return l
        except Exception: pass
    return []
