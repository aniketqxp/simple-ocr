from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import json, hashlib
out=Path('evidence/layout')
font=ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 25)
cases={
 'nested.png': ['def collect(items):','    result = []','    for item in items:','        if item > 10:','            result.append(item)','        result.sort()','    return result','print(collect([12, 4, 19]))'],
 'two-space.png': ['function total(values) {','  let sum = 0;','  for (const value of values) {','    sum += value;','  }','  return sum;','}','console.log(total([1, 2]));'],
 'alignment.png': ['query = build_query(', '    source="notes",', '    columns=["id", "name"],', '    limit=20,', ')', 'print(query)']}
rows=[]
for name,lines in cases.items():
 im=Image.new('RGB',(1050,440),'white'); d=ImageDraw.Draw(im)
 for i,line in enumerate(lines): d.text((45,30+i*43),line,font=font,fill='black')
 p=out/name; im.save(p)
 rows.append({'file':name,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'reference':'\n'.join(lines)})
(out/'manifest.json').write_text(json.dumps({'authorship':'Synthetic locally authored code, generated with Windows Consolas; no user images.','fixtures':rows},indent=2)+'\n',encoding='utf-8')
