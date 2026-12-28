import sys
from PIL import Image
cols=int(sys.argv[1]); out=sys.argv[2]; fs=sys.argv[3:]
ims=[Image.open(f'.shots/{f}.png').convert('RGB') for f in fs]
w,h=ims[0].size; rows=(len(ims)+cols-1)//cols
s=Image.new('RGB',(w*cols,h*rows))
for i,im in enumerate(ims): s.paste(im,((i%cols)*w,(i//cols)*h))
s.save(f'.shots/{out}.png')
