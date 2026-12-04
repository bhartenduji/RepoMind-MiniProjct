import React, {useEffect, useRef, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {Search, ArrowRight} from 'lucide-react';
import {navSections} from './Sidebar';

const commands = [
  {label:'Scan Repository',path:'/',action:'scan'},
  {label:'Add Repository',path:'/',action:'add'},
  ...navSections.flatMap(group=>group.items.map(item=>({label:item.label,path:item.path,action:''})))
];
function matches(label:string, query:string) {
  let i=0;
  const queryText=query.trim().toLowerCase();
  for(const char of label.toLowerCase()) if(char===queryText[i]) i++;
  return i===queryText.length;
}
export function CommandPalette() {
  const navigate=useNavigate();
  const dialog=useRef<HTMLDialogElement>(null);
  const [query,setQuery]=useState('');
  const [index,setIndex]=useState(0);
  const [recent,setRecent]=useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem('rm-recent')||'[]')}catch{return []}});
  const results=commands.filter(c=>matches(c.label,query)).sort((a,b)=>Number(recent.includes(b.label))-Number(recent.includes(a.label)));
  useEffect(()=>{const open=()=>{setQuery('');setIndex(0);dialog.current?.showModal()};const keys=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();dialog.current?.open?dialog.current.close():open()}};window.addEventListener('keydown',keys);window.addEventListener('rm-palette',open);return ()=>{window.removeEventListener('keydown',keys);window.removeEventListener('rm-palette',open)}},[]);
  function run(c:typeof commands[number]) {
    const next=[c.label,...recent.filter(r=>r!==c.label)].slice(0,5);
    setRecent(next);localStorage.setItem('rm-recent',JSON.stringify(next));
    dialog.current?.close();navigate(c.path,{state:c.action?{command:c.action}:null});
  }
  return <dialog className="rm-dialog" ref={dialog} aria-label="Command palette" onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}><div onKeyDown={e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setIndex(i=>(i+(e.key==='ArrowDown'?1:-1)+results.length)%Math.max(1,results.length))}
  }}><label><Search size={18}/><input autoFocus placeholder="Search or run a command…" value={query} onChange={e=>{setQuery(e.target.value);setIndex(0)}} onKeyDown={e=>{if(e.key==='Enter'&&results[index])run(results[index])}}/></label><div className="rm-results">{results.map((c,i)=><button key={c.label} className={i===index?'active':''} onClick={()=>run(c)}><span>{c.label}</span><ArrowRight size={15}/></button>)}{!results.length&&<p>No matching commands.</p>}</div></div></dialog>
}

