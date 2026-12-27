# Puts pictures from a test's folder side by side in one PNG: python sheet.py <the test's output folder> <out.png> <picture> [<picture> ...]. Needs Pillow.
import sys,re,glob,os
from PIL import Image
d,out,*names=sys.argv[1:]
ims=[]
for n in names:
    f=sorted(glob.glob(os.path.join(d,'pictures',n+'-*.bgra')))[0]; w,h=map(int,re.search(r'-(\d+)x(\d+)\.bgra',f).groups())
    im=Image.frombuffer('RGBA',(w,h),open(f,'rb').read()[:w*h*4],'raw','BGRA',0,1); bg=Image.new('RGBA',(w,h),(40,44,46,255)); bg.alpha_composite(im); ims.append(bg.convert('RGB'))
W=sum(i.width for i in ims)+12*(len(ims)-1); H=max(i.height for i in ims); s=Image.new('RGB',(W,H),(90,90,90)); x=0
for i in ims: s.paste(i,(x,0)); x+=i.width+12
s.save(out)
