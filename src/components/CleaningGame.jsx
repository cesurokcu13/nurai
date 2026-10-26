import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, Trophy } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import './cleaning-game.css';
const ROOMS = {"sohbet":{"title":"Sohbet Salonu","emoji":"🛋️"},"cafe":{"title":"Kafe","emoji":"☕"},"antre":{"title":"Antre","emoji":"🚪"},"abdest":{"title":"Abdesthane","emoji":"💧"},"tuvalet":{"title":"Tuvalet","emoji":"🚽"},"mutfak":{"title":"Mutfak","emoji":"🍵"}};
const formatDate = value => new Intl.DateTimeFormat('tr-TR', {dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Istanbul'}).format(new Date(value));
export default function CleaningGame({userProfile,onOpenAuth}) {
 const [roomId,setRoomId]=useState('sohbet');
 const [tasks,setTasks]=useState([]), [rows,setRows]=useState([]), [cycle,setCycle]=useState(null);
 const [error,setError]=useState(''),[saving,setSaving]=useState(false),[loading,setLoading]=useState(true);
 const [title,setTitle]=useState(''),[points,setPoints]=useState(20);
 const isAdmin=userProfile?.role==='admin';
 const load=useCallback(async()=>{
  if(!isSupabaseConfigured || !userProfile?.id){setLoading(false);return;}
  try {
   const results=await Promise.all([supabase.from('cleaning_tasks').select('*').order('created_at').order('task_key'),supabase.from('cleaning_game_completions').select('task_key,user_id,nickname,completed_at,cycle_start').order('completed_at',{ascending:false}),supabase.rpc('cleaning_cycle_start')]);
   for(const result of results) if(result.error) throw result.error;
   setTasks(results[0].data||[]);setRows(results[1].data||[]);setCycle(results[2].data);setError('');
  }catch{setError('Temizlik kayıtları yüklenemedi. Lütfen tekrar deneyin.');}finally{setLoading(false);}
 },[userProfile?.id]);
 useEffect(()=>{
  setTasks([]);setRows([]);setCycle(null);setLoading(true);load();
  if(!isSupabaseConfigured || !userProfile?.id)return;
  const channel=supabase.channel('cleaning-tracker').on('postgres_changes',{event:'*',schema:'public',table:'cleaning_game_completions'},load).on('postgres_changes',{event:'*',schema:'public',table:'cleaning_tasks'},load).subscribe();
  const timer=setInterval(load,30000);
  return ()=>{clearInterval(timer);supabase.removeChannel(channel);};
 },[load]);
 const currentRows=useMemo(()=>rows.filter(r=>new Date(r.cycle_start).getTime()===new Date(cycle).getTime()),[rows,cycle]);
 const completed=new Set(currentRows.map(r=>r.task_key));
 const roomTasks=tasks.filter(t=>t.room_id===roomId);
 const roomDone=roomTasks.filter(t=>completed.has(t.task_key)).length;
 const leaderboard=useMemo(()=>{
  const scores=new Map();
  currentRows.forEach(row=>{const entry=scores.get(row.user_id)||{id:row.user_id,name:row.nickname,score:0};entry.score+=tasks.find(t=>t.task_key===row.task_key)?.points||0;scores.set(row.user_id,entry);});
  return [...scores.values()].sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,'tr'));
 },[currentRows,tasks]);
 async function complete(task){
  if(!userProfile?.id){onOpenAuth();return;}if(saving)return;
  setSaving(true);setError('');
  try{const {error}=await supabase.from('cleaning_game_completions').insert({task_key:task.task_key,user_id:userProfile.id,nickname:userProfile.color_nickname||'Katılımcı',character_index:0});if(error && error.code!=='23505')throw error;await load();}
  catch{setError('Görev kaydedilemedi. Lütfen tekrar deneyin.');}finally{setSaving(false);}
 }
 async function addTask(event){
  event.preventDefault();if(!isAdmin||saving||!title.trim())return;setSaving(true);setError('');
  try{const {error}=await supabase.from('cleaning_tasks').insert({room_id:roomId,title:title.trim(),points:Number(points)});if(error)throw error;setTitle('');await load();}
  catch{setError('Görev eklenemedi. Yönetici yetkinizi ve bağlantınızı kontrol edin.');}finally{setSaving(false);}
 }
 const room=ROOMS[roomId];
 return <section className="cleaning-game paper-card dark:bg-slate-900 rounded-3xl p-4 sm:p-6 border border-stone-200/90 dark:border-slate-800 shadow-sm" aria-labelledby="clean-game-title">
 <div className="clean-game-heading"><div><h2 id="clean-game-title" className="text-2xl sm:text-3xl font-bold font-serif">Mekânı birlikte güzelleştirelim</h2><p className="mt-2 text-sm">Bir bölüm seç, yaptığın temizliği tamamlandı olarak işaretle.</p></div><div className="clean-game-score"><Trophy size={17}/><span><b>{leaderboard.find(r=>r.id===userProfile?.id)?.score||0}</b><small>puan</small></span></div></div>
 <p className="clean-game-mode-note">Görevler ve dönem skorları 14 günde bir yenilenir.{cycle && ' Sonraki yenilenme: '+formatDate(new Date(new Date(cycle).getTime()+14*86400000))}</p>
 {!userProfile?.id && <button className="clean-game-small-btn" onClick={onOpenAuth}>Görevleri görmek için giriş yap</button>}
 {error && <div role="alert" className="my-3 text-red-600">{error} <button onClick={load}>Tekrar dene</button></div>}
 {loading && <p role="status">Görevler yükleniyor…</p>}
 <div className="clean-game-layout mt-5"><div className="clean-game-map-panel"><div className="clean-game-panel-head"><div><h3>🗺️ Yerleşim haritası</h3><p>Bir alana dokunarak görevlerini gör.</p></div><div className="clean-game-progress"><b>{completed.size}</b><span>/{tasks.length} görev</span></div></div><CartoonMap selected={roomId} onSelect={setRoomId}/></div>
 <div className="clean-game-side"><div className="clean-game-task-panel"><div className="clean-game-panel-head"><div><h3>{room.emoji} {room.title}</h3><p>Görev tablosu • {roomDone}/{roomTasks.length} tamamlandı</p></div><span className="clean-game-room-progress">{roomTasks.length?Math.round(roomDone/roomTasks.length*100):0}%</span></div>
 <div className="clean-game-task-list">{roomTasks.map(task=>{const done=completed.has(task.task_key);const last=rows.find(row=>row.task_key===task.task_key);return <div key={task.task_key} className={'clean-game-task '+(done?'is-done':'')}><span className="clean-game-task-icon">{done?'✓':'🧹'}</span><div className="min-w-0"><b>{task.title}</b><small>{done?'Tamamlandı':task.points+' puan'}</small>{isAdmin && <small>Son tamamlanma: {last?formatDate(last.completed_at):'Henüz tamamlanmadı'}</small>}</div><button disabled={done||saving||!cycle} onClick={()=>complete(task)}>{done?'Bitti':'Tamamladım'}</button></div>})}</div>
 {isAdmin && <form onSubmit={addTask} className="cleaning-admin-form"><h4>{room.title} için görev ekle</h4><label>Görev adı<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={160} required/></label><label>Puan<input type="number" value={points} min="1" max="100" onChange={e=>setPoints(e.target.value)} required/></label><button className="clean-game-small-btn" disabled={saving}>Görev ekle</button></form>}
 </div><div className="clean-game-leaderboard"><div className="clean-game-panel-head"><div><h3>🏆 Skor tablosu</h3><p>Bu dönemde tamamlanan temizlik görevleri</p></div><Award size={20}/></div>{leaderboard.length?leaderboard.map((entry,i)=><div className="clean-game-leader" key={entry.id}><span className="clean-game-rank">{i+1}</span><b>{entry.name}</b><strong>{entry.score} puan</strong></div>):<p className="clean-game-empty-score">Bu dönemde henüz görev tamamlanmadı.</p>}</div></div></div></section>;
}
function CartoonMap({ selected, onSelect }) {
  const zones = [
    { id: 'sohbet', x: 18, y: 10, w: 43, h: 53, label: 'SOHBET SALONU', color: '#e8c893', sub: 'kürsü · sahne · kitaplık' },
    { id: 'antre', x: 64, y: 10, w: 13, h: 53, label: 'ANTRE', color: '#d7e7dd', sub: 'ayakkabılık' },
    { id: 'abdest', x: 80, y: 10, w: 19, h: 23, label: 'ABDESTHANE', color: '#c9e1d8', sub: 'lavabo · batarya' },
    { id: 'tuvalet', x: 80, y: 38, w: 19, h: 25, label: 'WC', color: '#d7e7dd', sub: 'tuvalet · lavabo' },
    { id: 'cafe', x: 20, y: 69, w: 32, h: 13, label: 'KAFE', color: '#e8c893', sub: 'masalar · çay' },
    { id: 'mutfak', x: 57, y: 69, w: 42, h: 13, label: 'MUTFAK', color: '#ead8b2', sub: 'tezgâh · raflar' }
  ];
  return <div className="clean-map-scroller"><svg className="clean-map" viewBox="0 0 900 560" role="img" aria-label="Sohbet salonu, antre, abdesthane, tuvalet, kafe ve mutfağın üstten görünüşlü çizgi film haritası">
    <defs><pattern id="cleanWood" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#e8c893"/><path d="M0 8h24M0 20h24" stroke="#d8b579" strokeWidth="1"/></pattern><pattern id="cleanTile" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#d8e8df"/><path d="M0 0h24v24H0z" fill="none" stroke="#bdd2c6" strokeWidth="1"/></pattern></defs>
    <rect width="900" height="560" rx="22" fill="#dbead7"/><rect x="18" y="18" width="864" height="524" rx="22" fill="#d1ddc0" stroke="#80977f" strokeWidth="6"/>
    {zones.slice(0, 4).map(z => <g key={z.id} className={`clean-map-zone ${selected === z.id ? 'selected' : ''}`} onClick={() => onSelect(z.id)} role="button" tabIndex="0" aria-label={`${z.label} görevlerini aç`} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onSelect(z.id)}><rect x={`${z.x}%`} y={`${z.y}%`} width={`${z.w}%`} height={`${z.h}%`} rx="14" fill={z.id === 'sohbet' ? 'url(#cleanWood)' : 'url(#cleanTile)'} stroke="#756952" strokeWidth="5"/><text x={`${z.x + z.w / 2}%`} y={`${z.y + 10}%`} className="clean-map-title">{z.label}</text><text x={`${z.x + z.w / 2}%`} y={`${z.y + 14}%`} className="clean-map-sub">{z.sub}</text>{z.id === 'sohbet' && <><rect x="32%" y="45%" width="15%" height="14%" rx="12" fill="#c97559" stroke="#9a5948" strokeWidth="4"/><text x="39.5%" y="53%" className="clean-map-object">KÜRSÜ &amp; SAHNE</text><rect x="20%" y="52%" width="3%" height="20%" rx="5" fill="#936c49"/><rect x="56%" y="52%" width="3%" height="20%" rx="5" fill="#936c49"/></>}</g>)}
    {zones.slice(4).map(z => <g key={z.id} className={`clean-map-zone ${selected === z.id ? 'selected' : ''}`} onClick={() => onSelect(z.id)} role="button" tabIndex="0" aria-label={`${z.label} görevlerini aç`} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onSelect(z.id)}><rect x={`${z.x}%`} y={`${z.y}%`} width={`${z.w}%`} height={`${z.h}%`} rx="12" fill="url(#cleanWood)" stroke="#756952" strokeWidth="5"/><text x={`${z.x + z.w / 2}%`} y={`${z.y + 6}%`} className="clean-map-title">{z.label}</text><text x={`${z.x + z.w / 2}%`} y={`${z.y + 9.3}%`} className="clean-map-sub">{z.sub}</text></g>)}
    <rect x="3%" y="10%" width="12%" height="53%" rx="12" fill="#d1ddc0" stroke="#8b9d7f" strokeWidth="3"/><text x="9%" y="38%" className="clean-map-title">GİRİŞ</text>
    <rect x="2%" y="85%" width="96%" height="12%" rx="12" fill="#cbd9b9" stroke="#80977f" strokeWidth="3"/><text x="50%" y="92%" className="clean-map-title">🌿 TERAS • BAHÇE</text>
  </svg></div>;
}
