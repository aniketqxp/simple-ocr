import test from 'node:test';
import assert from 'node:assert/strict';
import {reconstructCodeLayout, formatCodeWithLayout} from '../../src/layout.js';
import {formatCodeMode, formatTextMode} from '../../src/format.js';

function line(text, x, y, pitch = 10) {
  const content = text.trim();
  return {text: content + '\n', bbox:{x0:x,x1:x+content.length*pitch,y0:y,y1:y+8}, words:content.split(' ').filter(Boolean).map(word => ({symbols:[...word].map((char,i)=>({text:char,bbox:{x0:x+i*pitch}}))}))};
}
const text='alpha()\nbravo()\ncharlie()\ndelta()\nechoing()\n';
const lines=[line('alpha()',10,0),line('bravo()',50,20),line('charlie()',90,40),line('delta()',50,60),line('echoing()',10,80)];

test('reconstructs relative columns without keywords and preserves engine order', () => {
  assert.equal(reconstructCodeLayout(text,lines), 'alpha()\n    bravo()\n        charlie()\n    delta()\nechoing()\n');
});
test('does not invent an absolute indentation for a cropped first line', () => {
  const shifted=lines.map(l=>({...l,bbox:{...l.bbox,x0:l.bbox.x0+100,x1:l.bbox.x1+100},words:l.words.map(w=>({symbols:w.symbols.map(s=>({...s,bbox:{x0:s.bbox.x0+100}}))}))}));
  assert.equal(reconstructCodeLayout(text,shifted),reconstructCodeLayout(text,lines));
});
test('preserves blank lines and CRLF', () => {
  const raw='alpha()\r\n\r\nbravo()\r\ncharlie()\r\ndelta()\r\nechoing()\r\n';
  assert.equal(reconstructCodeLayout(raw,lines),'alpha()\r\n\r\n    bravo()\r\n        charlie()\r\n    delta()\r\nechoing()\r\n');
});
test('falls back for absent, mismatched, overlapping, or off-grid geometry', () => {
  assert.equal(reconstructCodeLayout(text,[]),text);
  assert.equal(reconstructCodeLayout(text,lines.slice(1)),text);
  assert.equal(reconstructCodeLayout(text,lines.map((l,i)=>i===1?{...l,text:'different'}:l)),text);
  assert.equal(reconstructCodeLayout(text,lines.map((l,i)=>i===1?{...l,bbox:{...l.bbox,y0:1,y1:9}}:l)),text);
  assert.equal(reconstructCodeLayout(text,lines.map((l,i)=>i===1?{...l,bbox:{...l.bbox,x0:54}}:l)),text);
});
test('leaves short lines alone unless their column is observed', () => {
  const short={text:'}\n',bbox:{x0:50,x1:55,y0:100,y1:108},words:[{symbols:[{text:'}',bbox:{x0:50}}]}]};
  assert.equal(reconstructCodeLayout(text+'}\n',[...lines,short]),reconstructCodeLayout(text,lines)+'    }\n');
  assert.equal(reconstructCodeLayout(text+'}\n',[...lines,{...short,bbox:{...short.bbox,x0:70,x1:75},words:[{symbols:[{text:'}',bbox:{x0:70}}]}]}]),reconstructCodeLayout(text,lines)+'}\n');
  const left={...short,bbox:{...short.bbox,x0:0,x1:5},words:[{symbols:[{text:'}',bbox:{x0:0}}]}]};
  assert.equal(reconstructCodeLayout(text+'}\n',[...lines,left]),text+'}\n');
});
test('rejects inconsistent glyph spacing and preserves existing indentation', () => {
  const noisy=line('noisy!!',50,100);
  noisy.words[0].symbols.forEach((s,i)=>{s.bbox.x0=[50,60,70,80,104,128,152][i]});
  assert.equal(reconstructCodeLayout(text+'noisy!!\n',[...lines,noisy]),reconstructCodeLayout(text,lines)+'noisy!!\n');
  const already='  '+text;
  assert.equal(reconstructCodeLayout(already,lines),already);
  const wrong=lines.map((l,i)=>i===1?{...l,bbox:{...l.bbox,x0:l.bbox.x0+4}}:l);
  assert.equal(reconstructCodeLayout(text,wrong),text);
  assert.equal(formatCodeWithLayout('x = "text"  \n',[]),'x = "text"  ');
});
test('opt-in cleaning preserves reconstructed lines and protected literals', () => {
  assert.equal(formatCodeWithLayout(text, lines),'alpha()\n    bravo()\n        charlie()\n    delta()\nechoing()');
  assert.equal(formatCodeWithLayout('x = "@"\ny = @\n',[]),'x = "@"\ny = 0');
});
test('default text and code formatters retain their existing behavior', () => {
  assert.equal(formatTextMode('Question?\nO first\nO second'), 'Question?\nA. first\nB. second');
  assert.equal(formatCodeMode('alpha()\n    bravo()'),'alpha() brav0()');
});
