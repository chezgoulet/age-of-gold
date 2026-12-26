"""Offline contact sheet of finished people GLBs, no graphics card: <people dir> <out image> <yaw> name...  (needs numpy and pillow). Shows paint and geometry faults, not shader ones."""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.4.2", "scipy==1.17.0", "pillow==12.0.0"]
# ///
"""Offline look at heads: soft.py <people_dir> <out.png> yaw names..   (hat, chin tags 1/3 shown)"""
import sys, json, gzip; from pathlib import Path; import numpy as np; from PIL import Image
T='/home/c/big/git/golden-age-wt/faces/tools/build-world-hair.py'
h={'__name__':'hair','__file__':T}; exec(compile(Path(T).read_text().rsplit('main()',1)[0],'hair','exec'),h); Glb,look=h['Glb'],h['look']
def load(d,name):
    d=Path(d); fc=json.loads((d/'faces.json').read_text())['people'][name]; n=fc['count']; sh=np.frombuffer((d/'faces.bin').read_bytes(),'i1')[fc['offset']:fc['offset']+n*16].reshape(4,n,4); kn=np.frombuffer(gzip.decompress((d/'kin.bin').read_bytes()),'i1')[fc['kin']:fc['kin']+n*24].reshape(6,n,4)
    g=Glb(d/f'{name}.glb'); m=next(m for m in g.j['meshes'] if m['name'].startswith('lod0')); pr=m['primitives'][0]; at=pr['attributes']; P,N,U=(g.get(at[k]).astype(float) for k in('POSITION','NORMAL','TEXCOORD_0')); tri=g.get(pr['indices']).reshape(-1,3).astype(int); pb=g.j['materials'][pr['material']]['pbrMetallicRoughness']
    return dict(fc=fc,sh=sh,kn=kn,P=P,N=N,U=U,tri=tri,img=g.image(pb['baseColorTexture']),mr=g.image(pb['metallicRoughnessTexture']),g=g,mesh=m,pr=pr)
def raster(s,yaw=0,S=700,span=.27,center=(0,-.01),hide=(2,4),jaw=0,smile=0,pitch=0):
    P=s['P']+s['sh'][0,:,:3]*(.05/127)*jaw+s['sh'][2,:,:3]*(.05/127)*smile; e=np.array(s['fc']['eyes']); tag=s['kn'][0,:,3]; T=s['tri']; q=P-e; c=q[T].mean(1); T=T[(np.abs(c[:,1])<span)&~np.isin(tag[T],hide).any(1)]
    cy,sy=np.cos(yaw),np.sin(yaw); q=q-[0,0,-.08]; x=q[:,0]*cy-q[:,2]*sy; z=q[:,0]*sy+q[:,2]*cy; y=q[:,1]; y,z=y*np.cos(pitch)-z*np.sin(pitch),y*np.sin(pitch)+z*np.cos(pitch)
    X=((x-center[0])/span+.5)*S; Y=(.5-(y-center[1])/span)*S; Z=np.full((S,S),-9.); I=np.full((S,S),-1); B=np.zeros((S,S,3)); s['T']=T
    img,mr,U=s['img'],s['mr'],s['U']
    for i,t in enumerate(T):
        a,b=X[t],Y[t]; x0,x1,y0,y1=max(0,int(np.ceil(a.min()))),min(S-1,int(a.max())),max(0,int(np.ceil(b.min()))),min(S-1,int(b.max()))
        if x1<x0 or y1<y0: continue
        d=(b[1]-b[2])*(a[0]-a[2])+(a[2]-a[1])*(b[0]-b[2])
        if abs(d)<1e-9: continue
        yy,xx=np.mgrid[y0:y1+1,x0:x1+1]; u=((b[1]-b[2])*(xx-a[2])+(a[2]-a[1])*(yy-b[2]))/d; v=((b[2]-b[0])*(xx-a[2])+(a[0]-a[2])*(yy-b[2]))/d; w=1-u-v; zz=u*z[t[0]]+v*z[t[1]]+w*z[t[2]]; k=(u>=0)&(v>=0)&(w>=0)&(zz>Z[yy,xx])
        if not k.any(): continue
        bb=np.stack([u,v,w],-1)[k]; al=look(img,bb@U[t])[:,3]; ok=al>.42; yk,xk=yy[k][ok],xx[k][ok]; Z[yk,xk]=zz[k][ok]; I[yk,xk]=i; B[yk,xk]=bb[ok]
    on=I>=0; t=T[I[on]]; b=B[on]; uv=np.einsum('ij,ijk->ik',b,U[t]); nn=np.einsum('ij,ijk->ik',b,s['N'][t]); nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-9; al=look(img,uv); L=.45+.55*np.clip(nn@np.array([.35,.45,.82]),0,1); out=np.full((S,S,4),.6); out[on]=al; out[...,:3][on]*=L[:,None]; return out,I,B,on
if __name__=='__main__':
    d,o,yaw,*names=sys.argv[1:]; row=[]
    for n in names:
        s=load(d,n); out,*_=raster(s,float(yaw)); row.append((out[...,:3].clip(0,1)*255).astype('u1'))
    k=4; row+= [np.zeros_like(row[0])]*(-len(row)%k); Image.fromarray(np.vstack([np.hstack(row[i:i+k]) for i in range(0,len(row),k)])).save(o)
